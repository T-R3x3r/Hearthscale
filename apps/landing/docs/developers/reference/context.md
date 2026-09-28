---
title: Backend API
description: Everything ctx offers an app's backend, and the namespace each part needs.
---

`activate(ctx)` receives the app's context, and every tool body and `invoke` handler runs with it. Every method is asynchronous, every value is JSON, files are paths inside mounts and blobs are asset ids. A part marked with a namespace is present only when the manifest's `uses` lists it. The types are exported by `@hearthscale/app`, from `packages/app/src/index.ts` in your checkout; the app host serves the package at runtime, so there is nothing to install.

```javascript
let ctx;

module.exports = {
  activate(context) {
    ctx = context;
  },
  tools: {
    greet(input, run) {
      return 'Hello, ' + input.name + '!';
    },
  },
  invoke: {
    async greetings() {
      return (await ctx.store.get('greetings')) ?? [];
    },
  },
};
```

## What the backend exports

| Export       | What it is                                                                                                                                            |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `activate`   | Runs once when the backend starts, with 5 seconds. Optional.                                                                                          |
| `deactivate` | Runs when the backend stops. Optional.                                                                                                                |
| `tools`      | One body per tool the manifest declares: `(input, run) => answer`. A declared tool without a body, or a body without a declaration, fails activation. |
| `invoke`     | Private handlers the app's own page calls: `(params, ctx) => value`, with 30 seconds each.                                                            |

## The app

| Member                    | What it is                                                            |
| ------------------------- | --------------------------------------------------------------------- |
| `ctx.app`                 | `{ id, version }`.                                                    |
| `ctx.api`                 | The app API major the manifest targets, `4`.                          |
| `ctx.mounts`              | The folders the host reaches at activation: `{ handle, path, mode }`. |
| `ctx.signal`              | Aborts when the backend stops.                                        |
| `ctx.log(level, message)` | A line in the log: `debug`, `info`, `warn` or `error`.                |

## Folders and files

| Member                                             | Needs   | What it does                                                                                                                                                                                                                                                         |
| -------------------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.roots.list()`                                 | `roots` | The mounts as they stand.                                                                                                                                                                                                                                            |
| `ctx.roots.request(purpose, shape)`                | `roots` | Raises the folder card for a `folder` or a `file`; the pick becomes a mount, read-write from a `mutating` tool body and read-only otherwise, and the host restarts with it. A file's mount holds that one file, named by `''` or its file name. `null` when refused. |
| `ctx.fs.read(path, { offset?, limit? })`           | `roots` | The text of a file inside a mount, `{ root, path }`.                                                                                                                                                                                                                 |
| `ctx.fs.list(path)`                                | `roots` | `{ dirs, files }` of a folder.                                                                                                                                                                                                                                       |
| `ctx.fs.write(path, text)`, `edit(path, old, new)` | `roots` | Writes, or replaces one occurrence, inside a read-write mount.                                                                                                                                                                                                       |
| `ctx.fs.export(asset, path)`                       | `roots` | Copies an asset's bytes to a path inside a read-write mount.                                                                                                                                                                                                         |

## Assets and state

| Member                                    | Needs     | What it does                                                         |
| ----------------------------------------- | --------- | -------------------------------------------------------------------- |
| `ctx.assets.get(id, range?)`              |           | `{ bytes, mediaType }` of an asset, or a `{ offset, length }` slice. |
| `ctx.assets.put(bytes, mediaType, name?)` |           | Stores bytes or text and answers the asset id.                       |
| `ctx.assets.import(path, mediaType)`      | `roots`   | Copies a file out of a mount into the store.                         |
| `ctx.assets.release(id)`                  |           | Drops the app's own reference.                                       |
| `ctx.store.get(key)`, `set`, `delete`     |           | The app's JSON store; `null` for a key never set.                    |
| `ctx.secrets.get(name)`, `set`            | `secrets` | The keychain; `null` for a name never set.                           |

## Network and programs

| Member                                             | Needs                 | What it does                                                                                                                                        |
| -------------------------------------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.net.fetch({ url, method?, headers?, body? })` | `environment.network` | One request through the relay, to a declared host. Bodies are base64.                                                                               |
| `ctx.net.connect(host, port, tls)`                 | `environment.network` | A relayed TCP or TLS stream: `write`, `startTls`, `close`, `on('data')`.                                                                            |
| `ctx.exec.run(argv, cwd, { wall? })`               | `exec`                | A program in the sandbox inside a mount: `wait()`, `cancel()`, `on('output')`.                                                                      |
| `ctx.surface.command(op, args)`                    | `surface`             | A browser command on the session's window, from an outbound tool; `show` from any tool. See [Surface commands](/docs/developers/reference/surface). |

## The person

| Member                                                         | Needs           | What it does                                                                                                                     |
| -------------------------------------------------------------- | --------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.ask({ kind, text })`                                      |                 | A card of a kind declared in `contributes.asks`, from inside a tool body. Answers `{ allow, option? }`.                          |
| `ctx.notify({ title, body, session? })`                        | `notifications` | An OS notification from the app; a click opens `session`, a conversation of this app or one it started.                          |
| `ctx.events.emit({ name, data, durable, session?, context? })` |                 | An event for the app's page; durable with a session, an entry in that conversation, which the model reads when `context` is set. |

## Conversations

| Member                                                                      | Needs                                             | What it does                                                                                                         |
| --------------------------------------------------------------------------- | ------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| `ctx.sessions.list()`                                                       | `sessions`                                        | The app's conversations and the ones it started elsewhere.                                                           |
| `ctx.sessions.open(id)`                                                     | `sessions`                                        | One conversation with its entries.                                                                                   |
| `ctx.sessions.create({ app?, agent?, project?, title?, message?, model? })` | `sessions`, and `sessions.create` for another app | A new conversation; answers `{ id }`.                                                                                |
| `ctx.sessions.send(id, text)`                                               | `sessions`                                        | Posts a message and starts the turn.                                                                                 |
| `ctx.sessions.wait(id)`                                                     | `sessions`                                        | Resolves when the turn ends: `{ turn, stopReason, text }`.                                                           |
| `ctx.sessions.on('finished' \| 'deleted', fn)`                              | `sessions`                                        | `finished`: a turn ended in a conversation the app started. `deleted`: any conversation on the computer was deleted. |
| `ctx.projects.list(app?)`                                                   | `sessions.create`                                 | The projects of an app this one may start conversations in.                                                          |

## Models, jobs and apps

| Member                                                                        | Needs       | What it does                                                                                                                                                                                                                           |
| ----------------------------------------------------------------------------- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ctx.models.complete(request, signal?)`                                       |             | One streaming completion on the app's chat card or the chat role.                                                                                                                                                                      |
| `ctx.models.for(app?)`                                                        |             | The chat cards this app's, or another app's, conversations may run on.                                                                                                                                                                 |
| `ctx.models.effective(kind, app?)`                                            |             | The card this app, or another app's agent, runs a kind on: `{ card, source }` or `{ card: null, reason }`.                                                                                                                             |
| `ctx.jobs.submit(kind, input)`, `get`, `cancel`, `on('progress')`             |             | Jobs on the cards the app runs each kind on. See [Jobs](/docs/developers/apps/jobs).                                                                                                                                                   |
| `ctx.apps.list()`, `on('changed', fn)`                                        |             | The enabled apps: `{ id, name, description, icon, agent, capabilities }`, where `icon` names the icon file per colour scheme (`{ light, dark }`, served at `/apps/<id>/ui/<file>`) or is `null`; `on('changed')` hears the set change. |
| `ctx.capabilities.search(queries, limit?)`, `call(name, input?, { signal }?)` | `catalogue` | The bus: `search` answers whole definitions, `call` answers `{ text, structured?, assets }`. See [The capability bus](/docs/developers/apps/capabilities).                                                                             |
| `ctx.readers.register(format, read)`                                          | `readers`   | A reader for a format declared in `contributes.formats`: `(bytes, name) => text`.                                                                                                                                                      |

## A tool's run

`(input, run)` receives `run.callId`, `run.context`, `run.signal` and `run.progress(text)`. `run.context` is `{ principal, origin, chain, session?, turn?, call? }`: who is calling, from where, and through whom. See [Build useful tools](/docs/developers/apps/tools#write-the-body).
