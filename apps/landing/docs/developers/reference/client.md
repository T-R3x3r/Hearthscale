---
title: The session API client
description: The typed client of the daemon's HTTP API, for a surface of your own.
---

The desktop and every other surface reach the daemon through `@hearthscale/client`: one method per route of the session API, and an event iterator with the resync rule built in. Use it to drive a running daemon from a script or a program of your own. The package is part of the Hearthscale source, in `packages/client` of your checkout, and it reads its types from `packages/contract` beside it: run your script inside the checkout's pnpm workspace, where `@hearthscale/client` resolves as a workspace dependency.

A surface is a window on the person's whole authority: it sees every app, every conversation and every card, and it answers cards. Guard the token as you would guard the person's own session.

## Attach

A surface registers one attachment with the daemon's bootstrap token, which the keychain holds for the data root under the service `hearthscale-platform (<data root>)` and the account `bootstrap`. The discovery file `hearthp.json` in the [data root](/docs/developers/start/workflow#data) names the daemon's port and instance; it is there only while the daemon runs.

```typescript
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import { connect, hello, register, type DiscoveryFile } from '@hearthscale/client';

// The platform data folder on Windows, unless HEARTHSCALE_DATA_ROOT names another.
const dataRoot =
  process.env.HEARTHSCALE_DATA_ROOT ??
  join(process.env.LOCALAPPDATA ?? '', 'Hearthscale', 'platform');
const discovery = JSON.parse(readFileSync(join(dataRoot, 'hearthp.json'), 'utf8')) as DiscoveryFile;
const url = `http://127.0.0.1:${discovery.port}`;
if ((await hello(url)).instanceId !== discovery.instanceId) throw new Error('another daemon');

const bootstrapToken = new Entry(`hearthscale-platform (${dataRoot})`, 'bootstrap').getPassword();
if (!bootstrapToken) throw new Error('the keychain holds no bootstrap token for this data root');
const registered = await register(url, bootstrapToken, { commands: false });
const client = connect({ url, token: registered.token });
```

`@napi-rs/keyring` reads the keychain from Node; any library that reads the system's keychain does the same.

`register` proves the daemon holds the same bootstrap token before it sends anything, and answers the attachment's token. `commands: true` offers the attachment as an executor for surface commands, which a window with a browser does and a script does not. `client.detach(registered.surface.id)` ends the attachment; an attachment with no open event stream is dropped 10 seconds after it registers or after its last stream closes, and its token then answers `unauthorized`.

`apps/landing/scripts/seed-demo.ts` in the checkout is a complete example: it attaches, archives the sessions of an app, and runs new conversations to their end.

## Events

`client.events(after, signal)` iterates the daemon's events from a sequence number, reconnecting on its own, until the signal aborts. A turn's entries arrive as `{ type: 'entry', entry }`; text streams as `text.delta`; the rest name what changed: `session.changed`, `app.changed`, `ask.changed`, `job.progress`, `market.install` and more. Start at `(await client.hello()).seq` for what happens from now on. After a drop, the iterator yields `{ type: 'resync' }` once the stream is back: the frames of the gap are gone, so read the state you show again.

```typescript
const stream = new AbortController();
for await (const event of client.events((await client.hello()).seq, stream.signal)) {
  if (event.type === 'resync') console.log('read everything again');
  if (event.type === 'entry' && event.entry.type === 'turn.finished') stream.abort();
}
```

## Groups

| Group                                              | What it reaches                                                                                                                                                                                                                          |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions`                                         | Create, list, get, entries, post a message or an interrupt, stop a program or a background command, move the leaf, change the title, model, project, pin or archive, delete, fork, compact, attach a folder or a file, the harness view. |
| `projects`, `memory`                               | Projects and their folders; the memory stores.                                                                                                                                                                                           |
| `asks`, `grants`, `levels`                         | The open cards and their answers; every grant; the permission levels.                                                                                                                                                                    |
| `apps`, `market`                                   | Installed apps and their state, enable and disable, headless app attachments, quick actions, dev links; the catalogue and installs.                                                                                                      |
| `connectors`, `capabilities`                       | Connectors, their tools and attachments; the bus, as an app's agent sees it.                                                                                                                                                             |
| `models`, `providers`, `jobs`                      | Cards, roles and completions; providers; jobs.                                                                                                                                                                                           |
| `assets`, `fs`, `vcs`, `terminals`                 | Assets; the files, repositories and terminals a window reads for its views, and the composer's file search.                                                                                                                              |
| `skills`, `readers`, `account`, `sandbox`, `views` | Every skill on the machine and the skills one conversation's agent carries; the apps' file readers; the account; the sandbox; the views a window hosts.                                                                                  |
| `workspace`, `opens`, `mentions`, `store`, `peers` | What a window shows, files and links it opens, the composer's `@` list, an app's store and its rooms.                                                                                                                                    |

Beside the groups, the client has `hello()`, which answers the daemon's sequence number and its running turns, `detach(id)`, `authority(after?)`, the log of every act that gave, moved or took away authority, `shutdown()` and `events(after, signal)`. Every method answers the route's JSON or throws a `ClientError` with the daemon's error code, message and status.

## Start a conversation, call a tool

`client.sessions.create({ app, agent, project, title, message })` starts a conversation of an app, on one of its [named agents](/docs/developers/apps/agent#named-agents) when `agent` names one, and runs the first turn when `message` is given, as `{ parts: [{ kind: 'text', text }] }`. The agent's budget from the manifest bounds each turn.

`client.capabilities.call(app, name, input)` runs a tool from the bus outside any conversation, with `app` as the caller and at that app's permission level; an app with no agent runs only the tools the person granted it. `name` is the tool as that app's agent finds it, such as `lookup_find_word`, and the answer is the tool's content and structured result.

## What a view gets instead

An app's view never holds a surface token. It talks to the window over the MCP Apps bridge, and the window calls the platform for it as its app, only on the routes of the extensions the app's `uses` names; see [the view bridge](/docs/developers/reference/bridge).
