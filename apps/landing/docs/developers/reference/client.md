---
title: Session API client
description: Connect scripts and programs to hearthp with the typed session API client.
---

Use `@hearthscale/client` to control a running daemon from your own script or program. It provides one typed method per session API route and an event iterator that handles reconnection and signals when you need to reload state. The desktop app uses the same client.

The package is part of the Hearthscale source, in `packages/client` of your checkout, and it reads its types from `packages/contract` beside it. Run your script inside the checkout's pnpm workspace, where `@hearthscale/client` resolves as a workspace dependency.

An attachment acts with the user's full authority: it can access every app, conversation and approval card, and answer cards. Protect its token as you would the user's own session.

## Attach to the daemon {#attach}

```typescript
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Entry } from '@napi-rs/keyring';
import { connect, hello, register, type DiscoveryFile } from '@hearthscale/client';

// The platform data folder on Windows, unless HEARTHSCALE_DATA_ROOT names another.
if (!process.env.HEARTHSCALE_DATA_ROOT && !process.env.LOCALAPPDATA) {
  throw new Error('LOCALAPPDATA is not set');
}
const dataRoot = process.env.HEARTHSCALE_DATA_ROOT
  ? resolve(process.env.HEARTHSCALE_DATA_ROOT)
  : join(process.env.LOCALAPPDATA!, 'Hearthscale', 'platform');
const discovery = JSON.parse(readFileSync(join(dataRoot, 'hearthp.json'), 'utf8')) as DiscoveryFile;
const url = `http://127.0.0.1:${discovery.port}`;
if ((await hello(url)).instanceId !== discovery.instanceId) throw new Error('another daemon');

const bootstrapToken = new Entry(`hearthscale-platform (${dataRoot})`, 'bootstrap').getPassword();
if (!bootstrapToken) throw new Error('the keychain holds no bootstrap token for this data root');
const registered = await register(url, bootstrapToken, { commands: false });
const client = connect({ url, token: registered.token });
```

Your program registers one attachment with the daemon's bootstrap token. The keychain holds the token for the data root, under the service `hearthscale-platform (<data root>)` and the account `bootstrap`. The example resolves the data root as the desktop app does, so the service name matches. `@napi-rs/keyring` reads the keychain from Node, and any library that reads the system's keychain works too.

The discovery file `hearthp.json` in the [data root](/docs/developers/start/workflow#data) holds the daemon's `pid`, `port`, `instanceId` and `api`. The daemon writes it when it starts and removes it when it closes. After an unclean shutdown, the file can remain even though the daemon is no longer running.

- `register` checks that the daemon holds the same bootstrap token before sending the bootstrap token, and returns the attachment's token.
- `commands: true` offers the attachment as a window that draws cards and runs surface commands. A desktop window sets it, and a script does not.
- `client.detach(registered.surface.id)` ends the attachment.
- The daemon drops an attachment with no open event stream 10 seconds after it registers, or 10 seconds after its last stream closes. Its token then fails with `unauthorized`.

`apps/landing/scripts/seed-demo.ts` in the checkout is a complete example. It attaches, archives the conversations of an app, and runs new conversations to their end.

## Read events {#events}

```typescript
const stream = new AbortController();
for await (const event of client.events((await client.hello()).seq, stream.signal)) {
  if (event.type === 'resync') console.log('read everything again');
  if (event.type === 'entry' && event.entry.type === 'turn.finished') stream.abort();
}
```

`client.events(after, signal)` iterates the daemon's events from a sequence number until the signal aborts. It reconnects by itself.

- A turn's entries arrive as `{ type: 'entry', entry }`.
- Text streams as `text.delta`.
- The other events name what changed: `session.changed`, `app.changed`, `ask.changed`, `job.progress`, `market.install` and more.

Start at `(await client.hello()).seq` to get what happens from now on.

The iterator yields `{ type: 'resync' }` when events were lost: after a dropped stream comes back, or when the daemon sends one because the stream fell behind or `after` is past the current sequence. Durable entries can be replayed, but transient events from the gap are lost. Reload the state your program displays.

## Method groups {#groups}

| Group                                              | What it reaches                                                                                                                                                                                                                                                                                                                                                                                  |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sessions`                                         | Create, import, list, get, entries, post a message or an interrupt, stop a program or a background command, move the leaf, change the title, model, project, pin, archive or rank, delete one or every conversation of an app, fork, compact, attach a folder or a file, the harness view.                                                                                                       |
| `projects`, `memory`                               | Projects and their folders; the memory stores.                                                                                                                                                                                                                                                                                                                                                   |
| `asks`, `grants`, `levels`                         | The open cards and their answers; every grant; the permission levels.                                                                                                                                                                                                                                                                                                                            |
| `apps`, `market`                                   | Installed apps and their state, enable and disable, headless app attachments, revoke and remove, what removed apps left behind, environments, sign-ins, package files, settings and settings tools, quick actions, dev links, a view's model installs (`installModel(id, target)`); the catalogue and installs.                                                                                  |
| `connectors`, `capabilities`                       | Connectors: add, remove, attach, sign in and out, review, reconnect and disconnect, and their tools; the tools and skills that apps share, as an app's agent sees them.                                                                                                                                                                                                                          |
| `models`, `providers`, `jobs`, `dictations`        | Cards, roles and per-app cards, the computer's model library, the local Server's usage data (`telemetry()`, `shareTelemetry(on)`, `tellInstallation(id)`), downloads, install requests to paired Servers (`installs()`), the Hearthscale Servers and their Discover (`servers()`, `discover(server, search)`, `repository(server, repo)`), warm-up and completions; providers; jobs; dictations. |
| `assets`, `fs`, `vcs`, `terminals`                 | Assets; the files, repositories and terminals a window reads for its views, and the composer's file search.                                                                                                                                                                                                                                                                                      |
| `skills`, `readers`, `account`, `sandbox`, `views` | Every skill on the computer and the skills one conversation's agent carries; the apps' file readers; the account; the sandbox; the views a window hosts.                                                                                                                                                                                                                                         |
| `workspace`, `opens`, `mentions`, `store`, `peers` | What a window shows, the files and links it opens, the composer's `@` list, an app's store and its rooms.                                                                                                                                                                                                                                                                                        |
| `accounts`, `triggers`, `notices`, `db`            | The user's accounts: list, attach to an app, detach, remove; the apps' triggers and the keys of their hotkeys (`setKeys(app, name, keys)`); a press of a notification's button; an app's database.                                                                                                                                                                                               |

The `store` and `db` groups accept only requests made by a window on behalf of a view. A direct script call fails with `this route is not open to the surface scope`.

The client also provides:

- `hello()`, which returns the daemon's sequence number, its running turns, its `api` and `instanceId`, the attachments, the sandbox and the environments.
- `detach(id)`.
- `authority(after?)`, the log of every act that gave, moved or took away authority.
- `answerCommand(id, result)`, a window's answer to a surface command it was sent.
- `shutdown()`.
- `events(after, signal)`.

Most methods return the route's JSON response. Others return a direct value: bytes for `fs.raw` and `assets.bytes`, a number for `sessions.deleteAll`, the value for `store.get`. A refused call throws a `ClientError` with the daemon's error `code`, `message` and `status`, and the rest of the error in `body`.

## Start a conversation or call a tool {#start-a-conversation-call-a-tool}

`client.sessions.create({ app, agent, project, title, message })` starts a conversation of an app. If `agent` names one of the app's [named agents](/docs/developers/apps/agent#named-agents), the conversation runs on it. Pass `message` as `{ parts: [{ kind: 'text', text }] }` to start the first turn immediately. The agent's budget from the manifest limits each turn.

`client.sessions.import({ app, title, source, messages })` writes a conversation another AI app kept as a conversation of the app's default agent, which reads it as its own history. `messages` holds `{ role: 'user' | 'assistant', text, model? }` in turn, the user's first; each reply shows `model`, else `source`, as its model. No turn runs.

`client.dictations.open({ app, language? })` starts a dictation on the app's transcription model and answers `{ id }`. Send the sound with `client.dictations.audio(id, pcm)`, as 16 kHz mono 16-bit PCM in parts of up to 10 seconds, and read the words with `client.dictations.events(id, signal)`: `partial` carries the words heard so far while the user speaks, on a model that hears speech as it comes, `segment` the final words, `error` a failure, and `done` follows them after `client.dictations.end(id)`. Other models send one `segment` once the dictation ends, and take at most 25 MiB of sound, about 14 minutes. `client.dictations.close(id)` drops a dictation at once, and a dictation that nothing feeds or reads for a minute is dropped. Hearthscale does not save the sound.

`client.capabilities.call(app, name, input)` runs one of the tools that apps share, outside any conversation, with `app` as the caller and at that app's permission level. An app with no agent runs only the tools the user granted it. `name` is the tool as that app's agent finds it, such as `lookup_find_word`. The result contains the tool's content and structured result. A tool that returns an error throws a `ClientError` with the code `refused`.

## Access from a view {#what-a-view-gets-instead}

App views receive no surface token. They communicate with the window through the MCP Apps bridge, and the window calls the daemon as the view's app. Extensions are limited to those declared in the app's `uses`. See [the view bridge](/docs/developers/reference/bridge).
