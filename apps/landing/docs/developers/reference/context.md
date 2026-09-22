---
title: Backend API
description: Everything ctx offers an app's backend, and the capability each part needs.
---

`activate(ctx)` receives the app's context. Every method is asynchronous, every value is JSON, and handles are opaque IDs. A part marked with a capability is present only when the manifest's `uses` lists it. The types are in `packages/app-sdk/src/index.ts`, exported by `@hearthscale/app`.

```javascript
const { defineApp, tool, p } = require('@hearthscale/app');
```

`defineApp({ activate, deactivate? })` defines the backend, `tool(declaration)` pairs a tool with its body, and `p` builds JSON Schema.

## The app

| Member                    | What it is                                                                     |
| ------------------------- | ------------------------------------------------------------------------------ |
| `ctx.app`                 | `{ id, version, dataDir }`. `dataDir` is the one folder the backend can write. |
| `ctx.api`                 | The platform API major, `1`.                                                   |
| `ctx.signal`              | Aborts when the app stops.                                                     |
| `ctx.log(level, message)` | A line in the log: `debug`, `info`, `warn` or `error`.                         |
| `ctx.onReady(fn)`         | Runs `fn` after activation.                                                    |
| `ctx.onDispose(fn)`       | Runs `fn` when the app stops, within 2 seconds.                                |

## Agent, tools and prompt

| Member                                     | Needs         | What it does                                                              |
| ------------------------------------------ | ------------- | ------------------------------------------------------------------------- |
| `ctx.agent(build)`                         |               | Composes the agent. See [Compose the agent](/docs/developers/apps/agent). |
| `ctx.tools.register(tool)`                 |               | Binds a tool declared in the manifest to its schema and body.             |
| `ctx.tools.file(root)`                     | `tools.file`  | The `read`, `write`, `edit` and `find` tools for a granted root.          |
| `ctx.tools.shell(root)`                    | `exec`        | The `bash` tool.                                                          |
| `ctx.tools.image()`                        | `tools.image` | The `create_image` tool.                                                  |
| `ctx.prompt.layer(name, text, volatility)` |               | A prompt layer, as `agent.prompt.layer` adds one.                         |

`build` receives `agent.prompt.layer(name, text, volatility)`, `agent.tools.add(...names)`, `agent.tools.use(...tools)` and `agent.skills.fromFolder(dir)`.

## Data

| Member                                           | Needs            | What it does                                                                                 |
| ------------------------------------------------ | ---------------- | -------------------------------------------------------------------------------------------- |
| `ctx.store.get(key)`                             |                  | A value, or `null` when the key was never set.                                               |
| `ctx.store.set(key, value)`                      |                  | Stores a JSON value.                                                                         |
| `ctx.store.delete(key)`                          |                  | Removes a value.                                                                             |
| `ctx.store.sessionGet(sessionId, key)`           | `memory.session` | A value kept for one of the app's conversations.                                             |
| `ctx.store.sessionSet(sessionId, key, value)`    | `memory.session` | Stores it.                                                                                   |
| `ctx.secrets.get(name)`                          | `secrets`        | A secret from the keychain, or `undefined`.                                                  |
| `ctx.secrets.set(name, value)`                   | `secrets`        | Stores a secret in the keychain.                                                             |
| `ctx.roots.request(label, purpose, want, shape)` | `roots`          | Asks the person for a `folder` or `file` to `read` or `write`. Answers a root ID, or `null`. |
| `ctx.roots.list()`                               | `roots`          | The roots the app holds: `{ id, label, capability }`.                                        |
| `ctx.files.read(handle)`                         |                  | The text of a file token, up to 50,000 characters.                                           |
| `ctx.files.bytes(handle, range?)`                |                  | Its bytes, or `{ offset, length }` of them.                                                  |

## Conversations

| Member                                               | Needs            | What it does                                                                        |
| ---------------------------------------------------- | ---------------- | ----------------------------------------------------------------------------------- |
| `ctx.sessions.list()`                                | `sessions`       | The app's conversations.                                                            |
| `ctx.sessions.open(id)`                              | `sessions`       | One conversation with its entries.                                                  |
| `ctx.sessions.append(id, entry)`                     | `sessions`       | Writes `{ kind, data, context? }` into it. With `context`, the model reads it.      |
| `ctx.sessions.spawn({ parent, app?, title? })`       | `sessions.spawn` | A child conversation, in this app or another. At most 4 per conversation.           |
| `ctx.sessions.continue(id, text)`                    | `sessions.spawn` | Sends a message to a child and starts its turn.                                     |
| `ctx.sessions.wait(id)`                              | `sessions.spawn` | Waits for the child's turn: `{ text, stop }`.                                       |
| `ctx.projects.list(app)`                             |                  | An app's projects.                                                                  |
| `ctx.ask({ kind, facts })`                           |                  | Asks the person a question declared in `askKinds`. Answers `{ allow }`.             |
| `ctx.events.emit({ type, data, durable, session? })` |                  | Tells the app's interface; durable with a session, writes it into the conversation. |
| `ctx.call(handler)`                                  |                  | Answers `client.call` from the interface: `(name, body, caller) => value`.          |

## Schedules and notifications

| Member                                                                                                      | Needs           | What it does                                                                    |
| ----------------------------------------------------------------------------------------------------------- | --------------- | ------------------------------------------------------------------------------- |
| `ctx.schedule.create(draft)`                                                                                | `scheduler`     | A schedule of the app's own. The first change asks the person under Supervised. |
| `ctx.schedule.set(id, patch)`, `remove(id)`, `list()`                                                       | `scheduler`     | Changes, removes and lists them.                                                |
| `ctx.schedules.all()`, `createFor(app, draft)`, `setFor`, `removeFor`, `runs(id)`, `runNow(id)`, `stop(id)` | `scheduler.all` | Every app's schedules.                                                          |
| `ctx.notify({ title, body, session? })`                                                                     | `notifications` | A notification from the app.                                                    |

A schedule draft has `id`, `title`, `prompt`, either a cron `spec` or one ISO time in `once`, and `session` (`new`, `named` or `here`), `catchUp` (`skip` or `once`) and `notify` (`all`, `failures` or `none`). There are no defaults for the last three.

## Models, apps and formats

| Member                                           | Needs     | What it does                                                            |
| ------------------------------------------------ | --------- | ----------------------------------------------------------------------- |
| `ctx.inference.run(slot, request)`               |           | Runs one of the app's [inference slots](/docs/developers/apps/models).  |
| `ctx.models.for(app)`                            |           | The chat models an app can run on, and its default.                     |
| `ctx.apps.list()`                                |           | The enabled apps: `{ id, name, icon, sessions, projects, agent }`.      |
| `ctx.extensions()`                               |           | The blocks other apps address to this app with `extends`.               |
| `ctx.connectors.onChange(fn)`                    |           | Calls `fn` with a connector's ID when one attached to the app changes.  |
| `ctx.readers.register(id, read)`                 | `readers` | Reads a file format declared in `formats`, for every app's `read` tool. |
| `ctx.sandbox.exec(argv, options)`, `wait(runId)` | `exec`    | Runs a program in the sandbox and waits for `{ exitCode, output }`.     |

## A tool's run context

`execute(args, run)` receives `run.sessionId`, `run.callId`, `run.signal`, `run.progress(text)`, `run.file(bytes, ext)` and `run.artifact(path)`. See [Build useful tools](/docs/developers/apps/tools#use-the-run-context).
