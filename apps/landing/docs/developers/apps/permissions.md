---
title: Permissions
description: Declare what your app calls and reaches, ask the user for folders, and see what each permission level allows.
---

Hearthscale separates what an app declares from what the user grants it. What your app asks for in the manifest, such as its environment, hosts, namespaces and tools, shows [when the user enables it](/docs/developers/apps#from-folder-to-running-app). The user grants folders, connectors and risky tool calls as the app uses them. Keep both narrow enough to explain in plain words.

## Declare the parts of Hearthscale you call (`uses`) {#declare-namespaces}

```json
"uses": ["store", "roots"]
```

List a namespace in `uses` before your backend or your views call that part of Hearthscale. A namespace you do not list is absent from `ctx`. Hearthscale refuses it to your views with an error such as `the app does not name "store" in "uses"`. Each entry is a consent fact on the enable card.

| Namespace         | Gives the backend                                                                                                                  | Gives the views                                                               |
| ----------------- | ---------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- |
| `roots`           | `ctx.roots` and `ctx.fs`: the granted folders, a way to ask for one, and the files in them.                                        | `hearthscale/roots/*`, and reads with `fs/*` and `vcs/*`.                     |
| `exec`            | `ctx.exec`: run a program in the sandbox, inside a mount.                                                                          |                                                                               |
| `secrets`         | `ctx.secrets`, stored in the system keychain.                                                                                      |                                                                               |
| `oauth`           | `ctx.oauth`: sign the user in to a service your app uses. See [Sign in to a service](/docs/developers/apps/sign-in).               |                                                                               |
| `notifications`   | `ctx.notify`.                                                                                                                      |                                                                               |
| `sessions`        | `ctx.sessions`: the app's conversations and the ones it started in other apps.                                                     | `hearthscale/sessions/*`: the app's conversations and projects.               |
| `sessions.create` | Conversations in other apps that have an agent, under a grant the user can narrow per app. Also `ctx.projects`.                    |                                                                               |
| `catalogue`       | `ctx.capabilities`: search and call the tools other apps offer. An agent's `tool_search` and `tool_call` need no entry.            |                                                                               |
| `readers`         | `ctx.readers`: read file formats for every app's `read` tool.                                                                      |                                                                               |
| `surface`         | `ctx.surface`: drive the app's web page from a tool's function. See [Surface commands](/docs/developers/reference/surface).        |                                                                               |
| `store`           | `ctx.store`: the app's JSON values. See [State and lifecycle](/docs/developers/apps/storage).                                      | `hearthscale/store/*`, the same values.                                       |
| `events`          | `ctx.events`: send events to the app's views, or into a conversation.                                                              | The backend's events, as `hearthscale/events/event`.                          |
| `models`          | `ctx.models`: completions on the app's chat model, and which model runs each kind. See [Run models](/docs/developers/apps/models). | `hearthscale/models/*` and MCP sampling.                                      |
| `jobs`            | `ctx.jobs`: picture, music, speech, transcription and embedding jobs. See [Jobs](/docs/developers/apps/jobs).                      | `hearthscale/jobs/*`.                                                         |
| `peers`           | `ctx.peers`: the app's rooms on other computers. See [Rooms](/docs/developers/apps/peers).                                         | `hearthscale/peers/*`.                                                        |
| `terminals`       |                                                                                                                                    | `hearthscale/terminals/*`: the user's shell, which the view types into.       |
| `files.open`      |                                                                                                                                    | `openai/files/open`. See [Open files and links](/docs/developers/apps/files). |
| `surfaces.open`   |                                                                                                                                    | `hearthscale/surfaces/open`: a surface or a conversation beside the view.     |

These need no entry: `ctx.assets`, `ctx.apps`, `ctx.settings` and `ctx.ask`. The exception is `ctx.assets.import`, which reads a mount and needs `roots`. `ctx.net` follows the environment's `network`. A view's slots, its tab's name, its modals, its widget state and its web page need no entry either.

Inside a tool's function, a call is also held to the tool's declared effects. A write, a program and a new conversation need the tool declared `mutating`. The network needs it declared `outbound`. See [Calls inside a tool's function](/docs/developers/reference/context#inside-a-tool-body).

## Declare the hosts you reach (`environment.network`) {#declare-hosts}

```json
"environment": { "kind": "process", "network": ["api.example.com"] }
```

`environment.network` lists the hosts the backend talks to. Each host is a consent fact. See [Network](/docs/developers/apps/environment#network) for the forms a host takes.

- The backend reaches the hosts through `ctx.net`, and Hearthscale relays the requests.
- The Marketplace scan checks your code against the list.
- A backend with no `network` reaches nothing through `ctx.net`.

A program the backend runs reaches:

- the hosts in `environment.network`, except from the function of a tool that is not declared `outbound`
- a host already allowed for its conversation
- every address while its level is Full access

## Ask the user for a folder {#ask-for-a-folder}

```javascript
const mount = await ctx.roots.request('The documents to answer questions from', 'folder');
if (mount === null) return 'No folder was chosen.';
await ctx.store.set('documents', mount.handle);
return 'The documents folder is chosen.';
```

An agent works in its [roots](/docs/developers/apps/roots). A backend that needs one of the user's folders asks for it, and gets a mount, never a raw path. This needs `roots` in `uses`.

The user sees a card that asks for a folder, and picks one. The pick becomes a grant, the grant becomes a mount, and the call returns the mount. The backend restarts with the mount once its calls and folder requests in flight have ended, so the call that asked cannot use it yet. Use it from the next call on:

```javascript
const root = await ctx.store.get('documents');
if (typeof root !== 'string') return 'Choose the documents folder first.';
const listing = await ctx.fs.list({ root, path: '' });
```

The mount is read-write when you ask from the function of a tool declared `mutating`, and read-only otherwise.

Treat `null` as a refusal: the user said no, closed the card, or left it unanswered for 10 minutes. Do not substitute another folder.

- A card raised inside a tool call of a conversation while no window is open waits, with no time limit, until a window opens and the user answers.
- A card raised outside a conversation's tool call, such as from a timer of yours, always expires after 10 minutes.

## Permission levels {#levels}

A call runs at the level of the conversation's app.

- In a turn, that is the app whose conversation it is.
- Outside a turn, it is the app the user acts in, such as the app whose view the user clicked, or the app whose backend calls.

A headless app or a connector in the call chain adds no level. A call that a [program](/docs/developers/apps/agent#programs) makes, or that a tool's function makes through `ctx.capabilities.call`, runs under the call that made it, at the same level and by the same rules as any other call. A [helper](/docs/developers/apps/agent#helpers) is a conversation of the same app, at the same level. A card it raises shows on the composer of the conversation that started it.

The user sets one level for every app under **Settings → Permissions**. They can give an app with an agent a level of its own: on the app's settings page, in its group under **Settings → Permissions**, or with the level switch on its composer.

### Supervised

Supervised shows a card for each act, which says in plain words what the act does. These ask:

- a tool that changes something or sends data out, unless the user allowed it always
- a path outside the roots
- a write into a read-only root
- a command where no sandbox is enforced
- what the sandbox kept a command or a program from
- a connector whose tools changed
- a view that opens a terminal, and each line it types
- a click in a view that changes something or sends data out

These run without a card: reads inside the agent's roots, writes inside a folder it may write, commands inside an enforced sandbox, and the tools the user allowed always.

### Auto

Auto shows no card. What Supervised asks about goes to a review by the model of the utility role, and a refusal is final: the agent reads its reason. A call whose review gets no answer is refused. The user cannot choose Auto while no model can review.

What Supervised runs without a card runs without a review. A click in a view is the user's own act, and runs without a review.

### Full access

Full access shows no card and runs no review: what Supervised asks about runs. Where the sandbox is enforced, commands and programs run in it. They reach every address, and what the sandbox kept one of them from is allowed for the later ones of its conversation. Where no sandbox is enforced, an agent's command runs with the user's own access.

### Limits below Bypass all permissions

At every level below [Bypass all permissions](#bypass), three limits hold for the agent's file tools and for every fenced command and program:

- no read or write of Hearthscale's state in its data root, such as its conversations, settings, grants and logs
- no read of a folder that holds credentials or a browser profile
- no connection to Hearthscale's port on this computer

Hearthscale refuses such a file tool call with an error and no card, and the sandbox keeps a fenced process out. The agents' workspaces and memory notes are in the data root too, and the agent reaches them as usual. An app's `data` folder belongs to its backend and its programs, and the agent's file tools do not reach it.

Where no sandbox is enforced, an agent's command runs with the user's own access, and these limits do not hold for it. Supervised asks, Auto reviews the command, and Full access runs it.

A lower level applies at once to new connections. When the level drops below Full access, a fenced command or program that still runs opens new connections only to the hosts allowed for it. A connection it opened before stays open until it ends.

### Apps with no agent

An app with no agent has no level of its own. Its backend and its views run what its enable card listed and the user's grants cover. Hearthscale refuses anything else with an error.

The programs its backend runs outside another app's call follow the global level. They reach every address while that level is Full access. When the sandbox keeps one from a path or a host, Supervised asks with a card, Auto sends it to the review, and Full access allows it for the app's later programs.

:::figure{caption="A tool call under Supervised. The card names the app, the tool and the package that offers it, and shows the call's arguments. More holds the lasting answer."}
![A permission card docked on the composer of a Caller conversation, under the turn's rows: Let Caller use Remember?, Caller wants to use Remember from Scratch board, the argument text Water the tomatoes on Friday, and More, Not now and Allow once.](/docs/images/dev-connector-card.jpg)
:::

### Bypass all permissions {#bypass}

```sh
hearthscale level <app> bypass --confirm
```

The fourth level gives an app's agent all the access the user has: no card, no review, and no sandbox for the agent's commands and the backend's programs. The user chooses it for one app only, on the app's settings page, after a warning. The level menu in the app's group under **Settings → Permissions** and the composer's level switch offer the other levels, and mark an app at this level with a warning sign. The CLI sets it with the command above.

At this level, the agent's commands and the programs the app's backend runs with `exec` run outside the sandbox, with the user's own access. No permission check stops a call: the protection of Hearthscale's data folder, the refusal of credential folders and the sandbox's folder tiers do not apply. A view's terminal and a connector's changed tools run with no card and no review. Hearthscale still writes every call to the authority log.

Beyond those programs, this level does not change what protects the user from an app's code. App backends, MCP servers and connectors still run in their environments, and views and web pages stay in their browser sandboxes. Nothing an app does can choose this level.

### Tool calls from a click in a view {#a-click-in-a-view}

A click inside a view is the user's own act. Full access and Auto run the tool it calls, and Supervised asks once. A tool that changes something or sends data out runs only on a click. Without a click, Hearthscale refuses the view's call with an error.

A tool that only the app's views may call, and a tool of the app's bundled MCP server, run at every level on a click in a view outside a conversation, such as a view that fills a tab. The user accepted these tools with the app.

The card names the act by the tool's `title` from the manifest, and quotes the label the view sends with the call ("The button said: Send thanks"). See [Call a tool](/docs/developers/views#tools).

## Questions the user answers at every level {#asks-at-every-level}

Some questions ask for input only the user can give, so Hearthscale asks them at every level:

- **A folder or a file.** `ctx.roots.request` raises a card with the picker. See [Ask the user for a folder](#ask-for-a-folder).
- **A sign-in.** `ctx.oauth.login` raises a card that names the service and the scopes. See [Sign in to a service](/docs/developers/apps/sign-in).
- **Your own questions.** Declare a kind under `asks` with the title its card shows. Then call `ctx.ask({ kind, text })` from inside a tool call of a conversation's turn. Anywhere else, the call is refused. The card shows the title, your text and a **Done** button. `ctx.ask` returns `allow` true once the user presses it, and false when the card closes another way. It grants no permission. Use it for a handoff, such as a step the user completes in your view.
- **The agent's questions.** An agent that names `ask` puts a question on a card, with up to four choices. The user answers with one, or in their own words. The answer grants nothing, and the question never expires. See [Ask the user a question](/docs/developers/apps/agent#questions).

## Ask for input with a form {#forms}

An MCP server of your app asks the user for input with a form: `elicitation/create`, or OpenAI's `openai/elicitation/create`. The form shows as a card at every level, on the conversation of the call that asked, or over the window. The card draws MCP's form fields and OpenAI's additions:

- text, with the formats email, web address, date, and date and time, a pattern and lengths; numbers; a switch
- a choice, drawn as the card's answer buttons, or as rows when its options carry pictures; several choices; suggested values; and the user's own words
- resources: the server's options, or the user's files and folders, which reach the server as `file:` addresses

A field's description shows in a tooltip. After **Send**, a problem shows under the field that has it. A refusal from Hearthscale shows on the card, which stays open. A form with a field the card cannot draw offers only **Not now**.

A resource whose `_meta["openai/preview"]` names a tool or a resource has a **Preview** button. Hearthscale runs that tool as the user's act, or reads that resource, and the card shows the tool's view or the text. A picture shows only as a `data:` address.

A form belongs to the tool call that asked for it. Hearthscale cancels a form that comes while none of the server's calls runs. It also cancels a form in a conversation that an app's backend started, because no user is there to answer.

## Handle a refusal {#respect-the-decision}

Hearthscale decides consent. A refusal, a cancellation or a missing namespace is a real outcome, and your app must handle it.

Keep secrets out of your views. A view reaches its backend through its tools, and Hearthscale knows which app is calling. A path mentioned in a prompt is not proof that the app may read it. A permission level controls what happens in conversations. It never lets an app enable another app, attach a connector or approve a Server connection.
