---
title: Permissions for extensions
description: Ask for the namespaces, hosts and folders your extension actually needs.
---

Hearthscale separates what an app declares from what a person grants it. The manifest's environment, namespaces and tools are shown [when the app is enabled](/docs/developers/apps#from-folder-to-running-app); folders, connectors and risky tool calls are granted as the app uses them. Keep both narrow enough to explain in plain language.

## Declare namespaces

List a namespace in `uses` before you call its part of `ctx`; a namespace you do not list is absent from `ctx`.

| Namespace         | Gives the backend                                                                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `roots`           | `ctx.roots` and `ctx.fs`: the granted folders, a way to ask for one, and files inside them.                                                                  |
| `exec`            | `ctx.exec`: run a program in the sandbox, inside a mount.                                                                                                    |
| `secrets`         | `ctx.secrets`, stored in the system keychain.                                                                                                                |
| `oauth`           | `ctx.oauth`: sign the person in to an online service of your app's own; see [Sign in to a service](/docs/developers/apps/sign-in).                           |
| `notifications`   | `ctx.notify`.                                                                                                                                                |
| `sessions`        | `ctx.sessions`: the app's own conversations and the ones it started elsewhere.                                                                               |
| `sessions.create` | Conversations in other apps with an agent, under a grant the person can narrow per app; `ctx.projects` for it, and with `models` also `ctx.models.for(app)`. |
| `catalogue`       | `ctx.capabilities`: search and call what other apps offer. An agent's `tool_search` and `tool_call` need no entry.                                           |
| `readers`         | `ctx.readers`: read file formats for every app's `read` tool.                                                                                                |
| `surface`         | `ctx.surface`: drive a browser tab in the conversation's window from a tool body; see [Surface commands](/docs/developers/reference/surface).                |
| `store`           | `ctx.store`: the app's JSON values, which its page shares; see [State and lifecycle](/docs/developers/apps/storage).                                         |
| `events`          | `ctx.events`: send events to the app's page, or into a conversation.                                                                                         |
| `models`          | `ctx.models`: completions on the app's chat model, and which model runs each kind; see [Run models](/docs/developers/apps/models).                           |
| `jobs`            | `ctx.jobs`: picture, music, speech, transcription and embedding jobs; see [Jobs](/docs/developers/apps/jobs).                                                |

`ctx.assets`, `ctx.apps` and `ctx.ask` need no entry, except `ctx.assets.import`, which reads a mount and needs `roots`. `ctx.net` follows the environment's `network`.

## Declare hosts

`environment.network` lists the hosts the backend talks to. The backend reaches them through `ctx.net`, the platform relays the requests, and the Marketplace scan checks your code against the list. A program the backend runs reaches the hosts in `environment.network`, except from a tool body that is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access. A backend with no `network` reaches nothing through `ctx.net`.

## Ask for a folder

An agent works in its [roots](/docs/developers/apps/roots). A backend that needs a folder of the person's asks for one; the answer is a mount, never a raw path:

```javascript
const mount = await ctx.roots.request('The documents to answer questions from', 'folder');
if (mount === null) return;
await ctx.store.set('documents', mount.handle);
```

This needs `roots` in `uses`. The person sees a card asking for a folder and picks one; the pick becomes a grant, the grant a mount, and the call answers the mount. The backend restarts with it once its calls in flight have ended, so the call that asked cannot use it yet. Use it from the next call on:

```javascript
const root = await ctx.store.get('documents');
const listing = await ctx.fs.list({ root, path: '' });
```

The mount is read-write when you ask from inside a tool body declared `mutating`, and read-only otherwise. Handle `null` as a refusal: the person said no or closed the card, or the card went unanswered for 10 minutes. A card raised inside a tool call of a conversation while no window is open waits, with no limit, until a window opens and the person answers. A card raised outside a conversation's tool call, such as in an `invoke` handler, always expires after 10 minutes. Do not substitute another folder.

## The permission levels {#levels}

A call runs at the level of the conversation's app. In a turn, that is the app whose conversation it is; outside a turn, the app the person acts in, such as the page's app or the app hosting a view, or the app whose backend calls. A plugin or a connector on the way brings no level of its own. A call a [program](/docs/developers/apps/agent#programs) makes, or a tool body makes through `ctx.capabilities.call`, runs under the call that made it, at the same level and by the same rules as any other call. A [helper](/docs/developers/apps/agent#helpers) is a conversation of the same app, at the same level, and a card it raises shows on the composer of the conversation that started it. The person sets one level for every app under **Settings → Permissions**, and can give an app its own on the app's settings page.

| Level                  | What asks, and what is reviewed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ---------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supervised             | One card per act, in words. A tool that changes something or sends data out asks, unless the person allowed it always, and so do a path outside the roots, a write into a read-only root, a command where no sandbox is enforced, what the sandbox kept a command or a program from, a connector whose tools changed, an app page that opens a terminal and each line it types, and a click in a view that changes something or sends data out. Reads inside the agent's roots, writes inside a folder it may write, commands inside an enforced sandbox and the tools the person allowed always run without a card. |
| Auto                   | No card. What Supervised asks about goes to a review, and a refusal is final: the agent reads its reason. What Supervised runs without a card runs without a review. A click in a view runs once the turn that drew the view has ended.                                                                                                                                                                                                                                                                                                                                                                              |
| Full access            | No card and no review: what Supervised asks about runs. Where the sandbox is enforced, commands and programs run in it; they reach every address, and what the sandbox kept one from is allowed for the later ones of its conversation. Where no sandbox is enforced, an agent's command runs with the person's own access.                                                                                                                                                                                                                                                                                          |
| Bypass all permissions | No card, no review and no sandbox for the agent's commands. See below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

At every level below Bypass all permissions, three limits hold for the agent's file tools and for every fenced command and program: no write into Hearthscale's own state in its data root, no read of a folder that holds credentials or a browser profile, and no connection to the platform's own port on this computer. A file tool is refused in words and with no card, and the sandbox keeps a fenced process from them. The agents' workspaces and each app's `data` folder are in the data root too, and they are written as usual. Where no sandbox is enforced, an agent's command runs with the person's own access and these limits do not hold for it: Supervised asks, Auto reviews it, and Full access runs it. A lower level applies at once to new connections: when its level drops below Full access, a fenced command or program that still runs opens new connections only to the hosts allowed for it, and a connection it opened before stays open until it ends.

An app with no agent has no level of its own. Its backend and its pages run what the facts of its enable card and the person's grants cover, and anything else is refused in words. The programs its backend runs outside another app's call follow the global level: they reach every address while it is Full access, and when the sandbox keeps one from a path or a host, Supervised asks with a card, Auto sends it to the review, and Full access allows it for the app's later programs.

:::figure{caption="A tool call under Supervised. The card names the app, the tool and the app that offers it, and shows the call's arguments; More holds the lasting answer."}
![A permission card docked on the composer of an Ash conversation, under the turn's rows: Let Ash use Send mail?, Ash wants to use Send mail from Scratch Note, the arguments to, subject and body, and More, Not now and Allow once.](/docs/images/dev-connector-card.jpg)
:::

### Bypass all permissions {#bypass}

The fourth level gives an app's agent all the access the person has. The person chooses it only on the app's settings page, after a warning; the composer's level switch offers the other three and marks an app at this level with a warning sign. The CLI sets it with `hearthscale level <app> bypass --confirm`.

At this level the agent's commands run outside the sandbox, with the person's own access, and nothing in the ladder stops a call: the protection of Hearthscale's data folder, the refusal of credential folders and the sandbox's folder tiers do not apply. An app page's terminal and a connector's changed tools run with no card and no review. Every call is still written to the authority log.

It does not change what protects the person from an app's own code: app backends and connectors still run in their environments, and views and pages stay in their browser sandboxes. Nothing an extension does can choose this level.

### A click in a view

A click inside a view is the person's own act: Full access and Auto run the tool it calls, and Supervised asks once. The card names the act by the tool's `title` from the manifest, and quotes the label the view sends with the call ("The button said: Send thanks"); see [Views](/docs/developers/apps/views#a-click-that-changes-something).

## Asks at every level

Some questions are input only the person can give, so they are asked at every level:

- **A folder or a file.** `ctx.roots.request` raises a card with the picker; see [Ask for a folder](#ask-for-a-folder).
- **A sign-in.** `ctx.oauth.login` raises a card that names the service and the scopes; see [Sign in to a service](/docs/developers/apps/sign-in).
- **Your own questions.** Declare a kind under `contributes.asks`, then call `ctx.ask({ kind, text })` from inside a tool body. The card shows your text and a **Done** button; it widens nothing. Use it for a handoff, such as a step the person completes in your page.
- **The agent's questions.** An agent that names `ask` puts a question on a card, with up to four choices, and the person answers with one or in their own words. It grants nothing and never expires. See [Questions](/docs/developers/apps/agent#questions).

## Respect the decision

The platform decides consent. A refusal, a cancellation or a missing namespace is a real outcome your app must handle.

Keep secrets and the platform's tokens out of `ui.js`: the page reaches its backend through the realm's client, which carries the app's identity. A path mentioned in a prompt is not proof that the app may read it. A permission level controls conversation actions; it never lets an extension enable another app, attach a connector or approve a Server connection.
