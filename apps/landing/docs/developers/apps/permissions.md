---
title: Permissions for extensions
description: Ask for the namespaces, hosts and folders your extension actually needs.
---

Hearthscale separates what an app declares from what a person grants it. The manifest's environment, namespaces and tools are shown [when the app is enabled](/docs/developers/apps#from-folder-to-running-app); folders, connectors and risky tool calls are granted as the app uses them. Keep both narrow enough to explain in plain language.

## Declare namespaces

List a namespace in `uses` before you call its part of `ctx`; a namespace you do not list is absent from `ctx`.

| Namespace         | Gives the backend                                                                                                      |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `roots`           | `ctx.roots` and `ctx.fs`: the granted folders, a way to ask for one, and files inside them.                            |
| `exec`            | `ctx.exec`: run a program in the sandbox, inside a mount.                                                              |
| `secrets`         | `ctx.secrets`, stored in the system keychain.                                                                          |
| `notifications`   | `ctx.notify`.                                                                                                          |
| `sessions`        | `ctx.sessions`: the app's own conversations and the ones it started elsewhere.                                         |
| `sessions.spawn`  | Child conversations through `delegate`; naming `delegate` implies it.                                                  |
| `sessions.create` | Conversations in another app, under a grant the person gives per app; `ctx.projects` and `ctx.models.for(app)` for it. |
| `catalogue`       | `ctx.capabilities`: search, describe and call what other apps offer; naming `tool_call` implies it.                    |
| `readers`         | `ctx.readers`: read file formats for every app's `read` tool.                                                          |
| `surface`         | `ctx.surface`: drive a tab of the person's browser from an outbound tool.                                              |

`ctx.assets`, `ctx.store`, `ctx.events`, `ctx.models`, `ctx.jobs`, `ctx.apps` and `ctx.ask` need no entry. `ctx.net` follows the environment's `network`.

## Declare hosts

`environment.network` lists the hosts the backend talks to. The backend reaches them through `ctx.net`, the platform relays the requests, the Marketplace scan checks your code against the list, and a command the backend runs in the sandbox reaches only them. A backend with no `network` reaches nothing.

## Ask for a folder

An agent works in its [roots](/docs/developers/apps/roots). A backend that needs a folder of the person's asks for one; the answer is a mount, never a raw path:

```javascript
const mount = await ctx.roots.request('The documents to answer questions from', 'folder');
if (mount === null) return;
const listing = await ctx.fs.list({ root: mount.handle, path: '' });
```

This needs `roots` in `uses`. The person sees a card asking for a folder and picks one; the pick becomes a grant, the grant a mount, and the host restarts with the mount. The mount is read-write when you ask from inside a tool body declared `mutating`, and read-only otherwise. Handle `null` as a refusal: the person said no, closed the card, or no window was open to ask. Do not substitute another folder.

## Asks while the app runs

Some decisions are made the first time they happen:

- **A tool call.** Under **Supervised**, every tool that changes something or sends data out asks first. **Auto** and **Full access** never ask; Auto reviews commands and file access outside the granted folders and refuses what fails the review.
- **A connector.** The person attaches a connector to an app in Settings; the first call of a connector tool that changes something asks under Supervised.
- **A signed-in page.** A surface command on a page where the person is signed in asks once per origin.
- **Your own questions.** Declare a kind under `contributes.asks`, then call `ctx.ask({ kind, text })` from inside a tool body. The card shows your text and a **Done** button, at every level; it widens nothing. Use it for a handoff, such as a sign-in the person completes.

:::figure{caption="A tool call under Supervised. The card names the app, the tool and its arguments."}
![A permission card in an Ash conversation: Ash wants to use scratchpost_send, with Always allow scratchpost_send, Not now and Allow once.](/docs/images/dev-connector-card.jpg)
:::

## Respect the decision

The platform decides consent. A refusal, a cancellation or a missing namespace is a real outcome your app must handle.

Keep secrets and the platform's tokens out of `ui.js`: the page reaches its backend through the realm's client, which carries the app's identity. A path mentioned in a prompt is not proof that the app may read it. A permission level controls conversation actions; it never lets an extension enable another app, attach a connector or approve a Server connection.
