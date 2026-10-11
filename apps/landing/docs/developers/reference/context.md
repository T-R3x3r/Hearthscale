---
title: Backend API
description: Backend exports, JavaScript globals and ctx members, including required uses entries.
---

`backend.js` implements the tools declared in your manifest. Hearthscale passes your app's context to `activate(ctx)` so your tool functions can use it. Install the types with `npm install --save-dev @hearthscale/app`.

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

This example needs a tool `remember` in the manifest and `store` in its `uses`. Written as `backend.ts`, the same backend imports its types from `@hearthscale/app`:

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

A tool function receives its input as `unknown`. Hearthscale checks the input against the tool's `input` schema before the function runs, so you can cast it to the shape the schema declares. Members gated by `uses` are optional in `AppContext`. When your manifest declares the required entry, use a non-null assertion such as `ctx.store!` with strict TypeScript.

The context follows these conventions:

- Every method of `ctx` returns a promise, with three exceptions. Each `on(…)` and `ctx.readers.register` return a function that stops what they started. `ctx.models.complete` returns an async iterable.
- Values are JSON, bytes are `Uint8Array`, files are paths inside mounts, and blobs are asset ids.
- A member is present only if your manifest declares the entry in its **Needs** column. Two exceptions: `ctx.assets.import` is always present, but Hearthscale refuses it without `roots`. `ctx.net` is present when the app declares a host in `environment.network` or the user granted it one.

## Backend exports {#what-the-backend-exports}

| Export       | What it is                                                                                                                                             |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `activate`   | Optional. Runs once at startup with a 5-second timeout.                                                                                                |
| `deactivate` | Runs when the backend stops. Optional.                                                                                                                 |
| `tools`      | One function per tool the manifest declares: `(input, run) => answer`. A declared tool with no function, or a function with no tool, fails activation. |

The backend is the module's default export, or the module itself when it has none. So `export default { … }`, named exports and `module.exports = { … }` all work. `hearthscale dev` and `hearthscale pack` bundle `backend.ts` or `backend.js`, with what it imports, into one ES module. See [What the link does](/docs/developers/start/workflow#what-the-link-does).

## JavaScript runtime {#engine}

The backend runs in a JavaScript isolate. It cannot load Node built-ins or additional files. Alongside the JavaScript language, these globals are available: `setTimeout`, `setInterval`, `clearTimeout`, `clearInterval`, `queueMicrotask`, `structuredClone`, `Event`, `EventTarget`, `AbortController`, `AbortSignal`, `DOMException`, `TextEncoder` and `TextDecoder` for UTF-8, `atob`, `btoa` and `console`.

`fetch`, `URL`, `crypto`, `Buffer` and `process` are unavailable. Use `ctx.net` for network access and `Uint8Array` for bytes.

`console.log`, `info` and `debug` write `INFO` lines to the daemon's log, and `console.warn` and `error` write `ERROR` lines. Uncaught exceptions and unhandled promise rejections are logged without stopping the backend.

The backend shares one worker process with the other apps' backends, each in its own isolate. Its heap and array buffers each have a limit of one eighth of the memory available when the backend starts.

- Past the heap cap, the backend ends with `the heap cap was reached`. That counts as a crash. If an app's backend crashes three times in five minutes, Hearthscale quarantines the app, unless it is linked with `hearthscale dev`.
- Exceeding the array-buffer limit fails that allocation with an error. The backend keeps running.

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
| `ctx.fs.read(path, { offset?, limit? })`           | `roots` | The text of a file inside a mount, `{ root, path }`: its first 256 KiB, from line `offset` (counted from 1), for `limit` lines. Refuses a binary file. |
| `ctx.fs.list(path)`                                | `roots` | `{ dirs, files }` of a folder.                                                                                                                         |
| `ctx.fs.write(path, text)`, `edit(path, old, new)` | `roots` | Writes a file, or replaces one occurrence of `old`, inside a read-write mount. `old` must occur exactly once.                                          |
| `ctx.fs.export(asset, path)`                       | `roots` | Copies an asset that the app or one of its conversations holds to a path inside a read-write mount.                                                    |

### Ask for a folder {#ask-for-a-folder}

`ctx.roots.request` turns the user's pick into a mount:

- The mount is read-write when a `mutating` tool asks, and read-only otherwise.
- The backend restarts with the new mount after its active calls and folder requests finish. The mount is available on the next call. A request made outside a tool call returns before the restart.
- A file's mount holds that one file, named by `''`, `.` or its file name.

## Assets, store, secrets and sign-in {#assets-and-state}

| Member                                                      | Needs     | What it does                                                                                                                 |
| ----------------------------------------------------------- | --------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `ctx.assets.get(id, range?)`                                |           | `{ bytes, mediaType }` of an asset that the app or one of its conversations holds, or a `{ offset, length }` slice.          |
| `ctx.assets.put(bytes, mediaType, name?)`                   |           | Stores bytes or text and returns the asset id.                                                                               |
| `ctx.assets.import(path, mediaType)`                        | `roots`   | Copies a file out of a mount into the store.                                                                                 |
| `ctx.assets.release(id)`                                    |           | Drops the app's reference to the asset.                                                                                      |
| `ctx.store.get(key)`, `set`, `delete`                       | `store`   | The app's JSON values, which its views share. `null` for a key never set.                                                    |
| `ctx.secrets.get(name)`, `set(name, value)`, `delete(name)` | `secrets` | The keychain. `null` for a name never set.                                                                                   |
| `ctx.oauth.login(request)`                                  | `oauth`   | Signs the user in to a service. Returns `true` once a token covers the scopes. See [Sign in](/docs/developers/apps/sign-in). |
| `ctx.oauth.token(issuer)`                                   | `oauth`   | The access token, refreshed past half its lifetime. `null` when the app must sign in again.                                  |
| `ctx.oauth.logout(issuer)`                                  | `oauth`   | Forgets the tokens, and revokes them where the issuer supports it. Returns a message when the service may still hold access. |

## Network and programs

| Member                                             | Needs                 | What it does                                                                                                                                                       |
| -------------------------------------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ctx.net.fetch({ url, method?, headers?, body? })` | `environment.network` | One request through the relay, to a declared host or a host the user granted. Bodies are base64.                                                                   |
| `ctx.net.connect(host, port, tls)`                 | `environment.network` | A relayed TCP or TLS stream to a declared or granted host, as a [connection](#connections).                                                                        |
| `ctx.exec.run(argv, cwd, { wall? })`               | `exec`                | Runs a program in the sandbox, inside a mount, as a [run](#runs).                                                                                                  |
| `ctx.surface.command(op, args)`                    | `surface`             | A command to the app's web page, from an outbound tool; `show` from any tool. Only inside a tool call. See [Surface commands](/docs/developers/reference/surface). |

Outside a tool call, `ctx.surface.command` fails with `capability.denied: surface.command runs inside a tool call`, including for `show`. The call must also belong to a conversation; otherwise it fails with `surface.command runs inside a session`.

### Connections from `ctx.net.connect` {#connections}

`ctx.net.connect` resolves when the stream opens. It delivers a byte stream without message boundaries, so your code must implement the protocol.

| Member             | What it is                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------------------ |
| `id`               | The connection's id.                                                                                               |
| `state`            | `plain` or `tls`.                                                                                                  |
| `write(bytes)`     | Sends a `Uint8Array` or a string.                                                                                  |
| `startTls()`       | Upgrades the same socket to TLS when your protocol asks for it, as `STARTTLS` does in mail. `state` becomes `tls`. |
| `close()`          | Closes the stream.                                                                                                 |
| `on('data', fn)`   | `fn(bytes)` for each chunk that arrives.                                                                           |
| `on('end', fn)`    | The other side has finished sending. The stream closes next.                                                       |
| `on('error', fn)`  | `fn({ code, message })` when the stream fails, such as `ECONNRESET`. `closed` follows.                             |
| `on('closed', fn)` | The stream is closed, by either side or by an error. Nothing arrives after it.                                     |

Each `on` returns a function that stops that listener.

### Programs from `ctx.exec.run` {#runs}

`ctx.exec.run(argv, cwd, { wall? })` starts `argv[0]` with the other items as its arguments, in a folder `cwd` inside a mount. It returns a run at once.

- `wall` sets the timeout in milliseconds. It defaults to 120,000 (120 seconds) and is clamped to 1,000–600,000 (1 second–10 minutes).
- The program reaches the hosts in `environment.network` and the hosts the user granted the app, except when the tool is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access. See [Running programs](/docs/developers/apps/environment#running-programs).
- At Bypass all permissions, the program runs outside the sandbox, with the user's own access.
- The program also stops when the user stops the turn that started it, when its conversation is deleted, and when your backend stops. The backend stops after a minute with no call, unless its `lifetime` is `service`.

| Member             | What it is                                                                                                                                                                                         |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`               | The run's id.                                                                                                                                                                                      |
| `wait()`           | Resolves when the program ends: `{ exitCode, output }`. `output` joins the standard output and error and keeps the last whole lines, up to 64,000 bytes. Sandbox denial details follow the output. |
| `cancel()`         | Stops the program.                                                                                                                                                                                 |
| `on('output', fn)` | `fn(text)` with the output so far, about four times a second while the program writes. Returns a function that stops that listener.                                                                |

## Cards, notifications and events {#the-person}

| Member                                                         | Needs           | What it does                                                                                                                                     |
| -------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ctx.ask({ kind, text })`                                      |                 | A card of a kind declared in `asks`, from inside a tool function. Returns `{ allow, option? }`.                                                  |
| `ctx.notify({ title, body, session? })`                        | `notifications` | A system notification from the app. A click opens `session`, a conversation of this app or one it started.                                       |
| `ctx.events.emit({ name, data, durable, session?, context? })` | `events`        | An event for the app's views. A durable event with a session is also an entry in that conversation, which the model reads when `context` is set. |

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

| Member                                                                        | Needs                                           | What it does                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.models.complete(request, signal?)`                                       | `models`                                        | One streaming completion on the app's chat model, as an async iterable of deltas. See [Run models](/docs/developers/apps/models#complete-on-the-chat-model). It never rejects: a failure is the last delta, with `stop: 'error'` and the reason in `error`. |
| `ctx.models.for(app?)`                                                        | `models`, and `sessions.create` for another app | The chat cards Hearthscale can run now, for this app's or another app's conversations. Not checked against the agent's `model` block. Rejects with `<app> has no agent` for an app without an agent.                                                        |
| `ctx.models.effective(kind, app?)`                                            | `models`, and `sessions.create` for another app | The card this app, or another app's agent, runs a kind on: `{ card, source }` or `{ card: null, reason }`.                                                                                                                                                  |
| `ctx.jobs.submit(kind, input)`, `get`, `cancel`, `on('progress')`             | `jobs`                                          | Jobs on the cards the app runs each kind on. See [Jobs](/docs/developers/apps/jobs).                                                                                                                                                                        |
| `ctx.peers.list()`, `send(room, data)`, `leave(room)`, `on(…)`                | `peers`                                         | The app's rooms with copies of itself on other computers. See [Rooms](/docs/developers/apps/peers).                                                                                                                                                         |
| `ctx.apps.list()`, `on('changed', fn)`                                        |                                                 | The enabled apps: `{ id, name, description, icon, agent, capabilities }`. `icon` names the icon file per colour scheme (`{ light, dark }`) or is `null`. `on('changed')` hears when the set changes.                                                        |
| `ctx.capabilities.search(queries, limit?)`, `call(name, input?, { signal }?)` | `catalogue`                                     | The tools and skills that apps share with each other. `search` returns whole definitions, and `call` returns `{ text, structured?, assets }`. See [Tools of other apps](/docs/developers/apps/capabilities).                                                |
| `ctx.readers.register(format, read)`                                          | `readers`                                       | A reader for a format declared in `formats`: `(bytes, name) => text`.                                                                                                                                                                                       |

## Inside a tool function {#inside-a-tool-body}

`(input, run)` receives `run.callId`, `run.context`, `run.signal` and `run.progress(text)`.

`run.context` is `{ principal, origin, chain, session?, turn?, call?, authoritySession? }`: who is calling, from where and through whom, and the conversation, turn and call the tool runs in. For a helper's call, `authoritySession` is the conversation at the root of its helpers, where its cards show. See [Build useful tools](/docs/developers/apps/tools#write-the-body).

A tool function's effects must match its tool's declaration:

- `ctx.net`, `ctx.peers.send`, `ctx.oauth.login` and every surface command except `show` need a tool declared `outbound`.
- `ctx.fs.write`, `edit` and `export`, `ctx.exec.run`, and `ctx.sessions.create` and `send` need a tool declared `mutating`.

Otherwise Hearthscale refuses the call with `capability.denied: this tool is not declared outbound`, or `mutating`. If the manifest omits a required `uses` entry, the corresponding member is absent and a direct request is refused with `capability.denied: the manifest does not use "<entry>"`.

## Types in @hearthscale/app {#types}

`@hearthscale/app` exports a type for everything on this page and on [the view bridge](/docs/developers/reference/bridge). Types exist only while you build: the build makes `@hearthscale/app` an empty module, so your bundle carries none of it.

| Type                | What it types                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `Manifest`          | The manifest, `app.json`.                                                                                                    |
| `Backend`           | What `backend.ts` exports: `activate`, `deactivate` and `tools`.                                                             |
| `AppContext`        | `ctx`. A part your manifest's `uses` does not name is absent, so its member is optional.                                     |
| `ToolBody`          | One tool function: `(input, run) => answer`, where the answer is text, `Content[]`, a `ToolAnswer` or one structured object. |
| `ToolRun`           | A tool function's `run`.                                                                                                     |
| `CapabilityAnswer`  | What `ctx.capabilities.call` returns.                                                                                        |
| `Connection`        | A [connection](#connections) from `ctx.net.connect`.                                                                         |
| `Run`               | A [run](#runs) from `ctx.exec.run`.                                                                                          |
| `HostSlot`          | A slot a view reserves. See [Host slots](/docs/developers/views/slots).                                                      |
| `ViewExtensionCall` | One call of the view bridge, typed by its method.                                                                            |

The package also exports these shapes:

- A tool's answer and its caller: `Content`, `Structured`, `ToolAnswer`, `CallContext`, `PrincipalRef` and `Origin`.
- Folders and the network: `Mount`, `MountPath`, `FetchParams`, `FetchAnswer` and `OAuthLogin`.
- Models: `CompletionRequest`, `ChatMessage`, `ChatContentPart`, `ToolDefinition`, `Sampling`, `CompletionDelta`, `ToolCall`, `Usage`, `CompletionStop`, `ModelKind`, `ModelListing`, `EffectiveModel` and `ModelSource`.
- Jobs: `Job`, `JobKind`, `JobInput` and `JobInputs`, which maps each kind to its input.
- Conversations: `SessionCreate`, `SessionListing`, `OpenedSession`, `TurnOutcome`, `Session`, `SessionStatus`, `SessionRoot`, `StopReason`, `SessionProcess`, `SessionCell` and `ProjectListing`.
- Apps, settings, rooms and the user: `AppListing`, `AppEvent`, `AppNotice`, `AppQuestion`, `AppAnswer`, `SettingValues` and `Room`.
- The window: `SurfaceOp`, `SurfaceAnswer`, `SurfaceResult`, `TerminalFrame`, `TerminalSnapshot`, `HostSlotKind`, `HostSlotNotification`, `SlotInsets` and `WebPageState`.
- The view bridge: `ViewHostMethods`, `ViewExtension`, `ViewExtensionMethod`, `ViewExtensionMethods`, `ViewExtensionNotification`, `ViewHostContext`, `HearthscaleHostCapability`, `ContentBlockMeta`, `ModelContextAnswer`, `MessageOptions`, `ResourceReadOptions`, `ResourceVersion`, `ResourcePath` and `FileInput`.

Use indexed access types for fields without a separate named type, such as a job's status or a mount's mode: `Job['status']`, `Mount['mode']`.
