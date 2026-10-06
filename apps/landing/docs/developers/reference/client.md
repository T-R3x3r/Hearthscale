---
title: The session API client
description: The typed client of the daemon's HTTP API, for a surface of your own.
---

The desktop, the CLI and every other surface reach the daemon through `@hearthscale/client`: one method per route of the session API, and an event iterator with the resync rule built in. Use it to drive a running daemon from a script or a program of your own. Its source is `packages/client/src/client.ts` in your checkout.

A surface is a window on the person's whole authority: it sees every app, every conversation and every card, and it answers cards. Guard the token as you would guard the person's own session.

## Attach

A surface registers one attachment with the daemon's bootstrap token, which the keychain holds for the data root under the service `hearthscale-platform (<data root>)` and the account `bootstrap`. The discovery file `hearthp.json` in the data root names the daemon's port and instance.

```typescript
import { connect, hello, register } from '@hearthscale/client';

const url = 'http://127.0.0.1:' + discovery.port;
if ((await hello(url)).instanceId !== discovery.instanceId) throw new Error('another daemon');
const registered = await register(url, bootstrapToken, { commands: false });
const client = connect({ url, token: registered.token });
```

`register` proves the daemon holds the same bootstrap token before it sends anything, and answers the attachment's token. `commands: true` offers the attachment as an executor for surface commands, which a window with a browser does and a script does not. `client.detach(registered.surface.id)` ends the attachment; an attachment with no open event stream is dropped 10 seconds after it registers or after its last stream closes, and its token then answers `unauthorized`.

`apps/landing/scripts/seed-demo.ts` in the checkout is a complete example: it attaches, archives the sessions of an app, and runs new conversations to their end.

## Events

`client.events(after, signal)` iterates the daemon's events from a sequence number, reconnecting on its own. A turn's entries arrive as `{ type: 'entry', entry }`; text streams as `text.delta`; the rest name what changed: `session.changed`, `app.changed`, `ask.changed`, `job.progress`, `market.install` and more. Start at `(await client.hello()).seq` for what happens from now on.

## Groups

| Group                                              | What it reaches                                                                                                                                                                                    |
| -------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sessions`                                         | Create, list, get, entries, post a message or an interrupt, stop a program or a background command, move the leaf, patch, delete, fork, compact, pin, attach a folder or a file, the harness view. |
| `projects`, `memory`                               | Projects and their folders; the memory stores.                                                                                                                                                     |
| `asks`, `grants`, `levels`                         | The open cards and their answers; every grant; the permission levels.                                                                                                                              |
| `apps`, `market`                                   | Installed apps and their state, enable and disable, headless app attachments, quick actions, dev links; the catalogue and installs.                                                                |
| `connectors`, `capabilities`                       | Connectors, their tools and attachments; the bus, as an app's agent sees it.                                                                                                                       |
| `models`, `providers`, `jobs`                      | Cards, roles and completions; providers; jobs.                                                                                                                                                     |
| `assets`, `fs`, `vcs`, `terminals`                 | Assets; the files, repositories and terminals a window reads for its views, and the composer's file search.                                                                                        |
| `skills`, `readers`, `account`, `sandbox`, `views` | Every skill on the machine and the skills one conversation's agent carries; the account; the sandbox; the views a window hosts.                                                                    |
| `workspace`, `opens`, `mentions`, `store`, `peers` | What a window shows, files and links it opens, the composer's `@` list, an app's store and its rooms.                                                                                              |

Every method answers the route's JSON or throws a `ClientError` with the daemon's error code, message and status.

## Start a conversation, call a tool

`client.sessions.create({ app, agent, project, title, message })` starts a conversation of an app, on one of its [named agents](/docs/developers/apps/agent#named-agents) when `agent` names one, and runs the first turn when `message` is given, as `{ parts: [{ kind: 'text', text }] }`. The agent's budget from the manifest bounds each turn.

`client.capabilities.call(app, name, input)` runs a tool from the bus outside any conversation, with `app` as the caller and at that app's permission level; an app with no agent runs only the tools the person granted it. `name` is the tool as that app's agent finds it, such as `lookup_find_word`, and the answer is the tool's content and structured result.

## What a view gets instead

An app's view never holds a surface token. It talks to the window over the MCP Apps bridge, and the window calls the platform for it as its app, only on the routes of the extensions the app's `uses` names; see [the view bridge](/docs/developers/reference/bridge).
