---
title: Permissions
description: Ask for the namespaces, hosts and folders your app actually needs.
---

Hearthscale separates what an app declares from what a person grants it. The manifest's consent facts, such as its environment, hosts, namespaces and tools, are shown [when the app is enabled](/docs/developers/apps#from-folder-to-running-app); folders, connectors and risky tool calls are granted as the app uses them. Keep both narrow enough to explain in plain language.

## Declare namespaces

List a namespace in `uses` before your backend or your views call its part of the platform; a namespace you do not list is absent from `ctx` and refused to your views, in words such as `the app does not name "store" in "uses"`. Each entry is a consent fact on the enable card.

| Namespace         | Gives the backend                                                                                                                  | Gives the views                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `roots`           | `ctx.roots` and `ctx.fs`: the granted folders, a way to ask for one, and files inside them.                                        | `hearthscale/roots/*`, and reads with `fs/*` and `vcs/*`.                     |
| `exec`            | `ctx.exec`: run a program in the sandbox, inside a mount.                                                                          |                                                                               |
| `secrets`         | `ctx.secrets`, stored in the system keychain.                                                                                      |                                                                               |
| `oauth`           | `ctx.oauth`: sign the person in to a service of your app's own; see [Sign in to a service](/docs/developers/apps/sign-in).         |                                                                               |
| `notifications`   | `ctx.notify`.                                                                                                                      |                                                                               |
| `sessions`        | `ctx.sessions`: the app's own conversations and the ones it started elsewhere.                                                     | `hearthscale/sessions/*`: the app's conversations and projects.               |
| `sessions.create` | Conversations in other apps with an agent, under a grant the person can narrow per app; `ctx.projects` for it.                     |                                                                               |
| `catalogue`       | `ctx.capabilities`: search and call what other apps offer. An agent's `tool_search` and `tool_call` need no entry.                 |                                                                               |
| `readers`         | `ctx.readers`: read file formats for every app's `read` tool.                                                                      |                                                                               |
| `surface`         | `ctx.surface`: drive the app's web page from a tool body; see [Surface commands](/docs/developers/reference/surface).              |                                                                               |
| `store`           | `ctx.store`: the app's JSON values; see [State and lifecycle](/docs/developers/apps/storage).                                      | `hearthscale/store/*`, the same values.                                       |
| `events`          | `ctx.events`: send events to the app's views, or into a conversation.                                                              | The backend's events, as `hearthscale/events/event`.                          |
| `models`          | `ctx.models`: completions on the app's chat model, and which model runs each kind; see [Run models](/docs/developers/apps/models). | `hearthscale/models/*` and MCP sampling.                                      |
| `jobs`            | `ctx.jobs`: picture, music, speech, transcription and embedding jobs; see [Jobs](/docs/developers/apps/jobs).                      | `hearthscale/jobs/*`.                                                         |
| `peers`           | `ctx.peers`: the app's rooms on other computers; see [Rooms](/docs/developers/apps/peers).                                         | `hearthscale/peers/*`.                                                        |
| `terminals`       |                                                                                                                                    | `hearthscale/terminals/*`: the person's shell, typed into by the view.        |
| `files.open`      |                                                                                                                                    | `openai/files/open`; see [Open files and links](/docs/developers/apps/files). |
| `surfaces.open`   |                                                                                                                                    | `hearthscale/surfaces/open`: a surface or a conversation beside the view.     |

`ctx.assets`, `ctx.apps`, `ctx.settings` and `ctx.ask` need no entry, except `ctx.assets.import`, which reads a mount and needs `roots`. `ctx.net` follows the environment's `network`. A view's slots, its tab's name, its modals, its widget state and its web page need no entry either.

Inside a tool body, a call is also held to the tool's declared effects: a write, a program and a new conversation need the tool declared `mutating`, and the network needs it declared `outbound`. See [Inside a tool body](/docs/developers/reference/context#inside-a-tool-body).

## Declare hosts

`environment.network` lists the hosts the backend talks to, each a consent fact; see [Network](/docs/developers/apps/environment#network) for the forms a host takes. The backend reaches them through `ctx.net`, the platform relays the requests, and the Marketplace scan checks your code against the list. A program the backend runs reaches the hosts in `environment.network`, except from a tool body that is not declared `outbound`. It also reaches a host already allowed for its conversation, and every address while its level is Full access. A backend with no `network` reaches nothing through `ctx.net`.

## Ask for a folder

An agent works in its [roots](/docs/developers/apps/roots). A backend that needs a folder of the person's asks for one; the answer is a mount, never a raw path:

```javascript
const mount = await ctx.roots.request('The documents to answer questions from', 'folder');
if (mount === null) return 'No folder was chosen.';
await ctx.store.set('documents', mount.handle);
return 'The documents folder is chosen.';
```

This needs `roots` in `uses`. The person sees a card asking for a folder and picks one; the pick becomes a grant, the grant a mount, and the call answers the mount. The backend restarts with it once its calls in flight have ended, so the call that asked cannot use it yet. Use it from the next call on:

```javascript
const root = await ctx.store.get('documents');
if (typeof root !== 'string') return 'Choose the documents folder first.';
const listing = await ctx.fs.list({ root, path: '' });
```

The mount is read-write when you ask from inside a tool body declared `mutating`, and read-only otherwise. Handle `null` as a refusal: the person said no or closed the card, or the card went unanswered for 10 minutes. A card raised inside a tool call of a conversation while no window is open waits, with no limit, until a window opens and the person answers. A card raised outside a conversation's tool call, such as from a timer of your own, always expires after 10 minutes. Do not substitute another folder.

## The permission levels {#levels}

A call runs at the level of the conversation's app. In a turn, that is the app whose conversation it is; outside a turn, the app the person acts in, such as the app whose view the person clicked, or the app whose backend calls. A headless app or a connector on the way brings no level of its own. A call a [program](/docs/developers/apps/agent#programs) makes, or a tool body makes through `ctx.capabilities.call`, runs under the call that made it, at the same level and by the same rules as any other call. A [helper](/docs/developers/apps/agent#helpers) is a conversation of the same app, at the same level, and a card it raises shows on the composer of the conversation that started it. The person sets one level for every app under **Settings → Permissions**, and can give an app with an agent its own: on the app's settings page, in its group under **Settings → Permissions**, or with the level switch on its composer.

| Level                  | What asks, and what is reviewed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Supervised             | One card per act, in words. A tool that changes something or sends data out asks, unless the person allowed it always, and so do a path outside the roots, a write into a read-only root, a command where no sandbox is enforced, what the sandbox kept a command or a program from, a connector whose tools changed, a view that opens a terminal and each line it types, and a click in a view that changes something or sends data out. Reads inside the agent's roots, writes inside a folder it may write, commands inside an enforced sandbox and the tools the person allowed always run without a card. |
| Auto                   | No card. What Supervised asks about goes to a review by the model of the utility role, and a refusal is final: the agent reads its reason. A call whose review gets no answer is refused, and Auto cannot be chosen while no model can review. What Supervised runs without a card runs without a review. A click in a view is the person's own act and runs without a review.                                                                                                                                                                                                                                  |
| Full access            | No card and no review: what Supervised asks about runs. Where the sandbox is enforced, commands and programs run in it; they reach every address, and what the sandbox kept one from is allowed for the later ones of its conversation. Where no sandbox is enforced, an agent's command runs with the person's own access.                                                                                                                                                                                                                                                                                     |
| Bypass all permissions | No card, no review and no sandbox for the agent's commands and the backend's programs. See below.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

At every level below Bypass all permissions, three limits hold for the agent's file tools and for every fenced command and program: no read or write of Hearthscale's own state in its data root, such as its conversations, settings, grants and logs, no read of a folder that holds credentials or a browser profile, and no connection to the platform's own port on this computer. A file tool is refused in words and with no card, and the sandbox keeps a fenced process from them. The agents' workspaces and memory notes are in the data root too, and the agent reaches them as usual; an app's `data` folder is its backend's and its programs', and the agent's file tools do not reach it. Where no sandbox is enforced, an agent's command runs with the person's own access and these limits do not hold for it: Supervised asks, Auto reviews it, and Full access runs it. A lower level applies at once to new connections: when its level drops below Full access, a fenced command or program that still runs opens new connections only to the hosts allowed for it, and a connection it opened before stays open until it ends.

An app with no agent has no level of its own. Its backend and its views run what the facts of its enable card and the person's grants cover, and anything else is refused in words. The programs its backend runs outside another app's call follow the global level: they reach every address while it is Full access, and when the sandbox keeps one from a path or a host, Supervised asks with a card, Auto sends it to the review, and Full access allows it for the app's later programs.

:::figure{caption="A tool call under Supervised. The card names the app, the tool and the package that offers it, and shows the call's arguments; More holds the lasting answer."}
![A permission card docked on the composer of a Caller conversation, under the turn's rows: Let Caller use Remember?, Caller wants to use Remember from Scratch board, the argument text Water the tomatoes on Friday, and More, Not now and Allow once.](/docs/images/dev-connector-card.jpg)
:::

### Bypass all permissions {#bypass}

The fourth level gives an app's agent all the access the person has. The person chooses it for one app only, on the app's settings page, after a warning. The level menu in the app's group under **Settings → Permissions** and the composer's level switch offer the other levels and mark an app at this level with a warning sign. The CLI sets it with `hearthscale level <app> bypass --confirm`.

At this level the agent's commands and the programs the app's backend runs with `exec` run outside the sandbox, with the person's own access, and nothing in the ladder stops a call: the protection of Hearthscale's data folder, the refusal of credential folders and the sandbox's folder tiers do not apply. A view's terminal and a connector's changed tools run with no card and no review. Every call is still written to the authority log.

Beyond those programs, it does not change what protects the person from an app's own code: app backends, MCP servers and connectors still run in their environments, and views and web pages stay in their browser sandboxes. Nothing an app does can choose this level.

### A click in a view

A click inside a view is the person's own act: Full access and Auto run the tool it calls, and Supervised asks once. A tool that changes something or sends data out runs only on a click; without one, the view's call is refused in words. A tool only the app's views may call, and a tool of the app's bundled MCP server, run on a click inside a view outside a conversation, such as one that fills a tab, at every level, because the person accepted them with the app. The card names the act by the tool's `title` from the manifest, and quotes the label the view sends with the call ("The button said: Send thanks"); see [Call a tool](/docs/developers/views#tools).

## Asks at every level

Some questions are input only the person can give, so they are asked at every level:

- **A folder or a file.** `ctx.roots.request` raises a card with the picker; see [Ask for a folder](#ask-for-a-folder).
- **A sign-in.** `ctx.oauth.login` raises a card that names the service and the scopes; see [Sign in to a service](/docs/developers/apps/sign-in).
- **Your own questions.** Declare a kind under `asks` with the title its card shows, then call `ctx.ask({ kind, text })` from inside a tool call of a conversation's turn; anywhere else it is refused. The card shows the title, your text and a **Done** button. `ctx.ask` answers `allow` true once the person presses it, and false when the card closes another way; it widens nothing. Use it for a handoff, such as a step the person completes in your view.
- **The agent's questions.** An agent that names `ask` puts a question on a card, with up to four choices, and the person answers with one or in their own words. It grants nothing and never expires. See [Questions](/docs/developers/apps/agent#questions).

## Forms {#forms}

An MCP server of your app asks the person for input with a form, `elicitation/create` or OpenAI's `openai/elicitation/create`, and the form shows as a card at every level, on the conversation of the call that asked, or over the window. The card draws MCP's form fields and OpenAI's additions:

- text, with the formats email, web address, date, and date and time, a pattern and lengths; numbers; a switch;
- a choice, drawn as the card's own answer buttons, or as rows when its options carry pictures; several choices; suggested values; and the person's own words;
- resources: the server's options, or the person's own files and folders, which reach the server as `file:` addresses.

A field's description shows in a tooltip. After **Send**, a problem shows under the field that has it, and a refusal of the platform shows on the card, which stays open. A form with a field the card cannot draw offers only **Not now**. A resource whose `_meta["openai/preview"]` names a tool or a resource has a **Preview** press: Hearthscale runs that tool as the person's act, or reads that resource, and the card shows the tool's view or the text. A picture shows only as a `data:` address.

A form belongs to the tool call that asked for it. A form that comes while none of the server's calls runs is cancelled, and so is a form in a conversation that an app's backend started, where no person is there to answer.

## Respect the decision

The platform decides consent. A refusal, a cancellation or a missing namespace is a real outcome your app must handle.

Keep secrets out of your views: a view reaches its backend through its tools, and the platform knows which app is calling. A path mentioned in a prompt is not proof that the app may read it. A permission level controls conversation actions; it never lets an app enable another app, attach a connector or approve a Server connection.
