---
title: Permissions
description: Declare the APIs and network hosts your app needs, request folder access and handle permission decisions.
---

Hearthscale separates what an app declares from what the user grants it. The manifest declares the environment, hosts, namespaces and tools shown [when the user enables it](/docs/developers/apps#from-folder-to-running-app). The user grants access to folders, connectors and tool calls as needed. Request only the access your app needs, and describe it clearly.

## Declare platform APIs (`uses`) {#declare-namespaces}

```json
"uses": ["store", "roots"]
```

List each platform namespace your backend or views need in `uses`. If you omit a namespace, it is absent from `ctx`, and view calls to it fail with an error such as `the app does not name "store" in "uses"`. The enable card lists each entry for the user to approve.

| Namespace         | Gives the backend                                                                                                                                      | Gives the views                                                                                            |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------- |
| `roots`           | `ctx.roots` and `ctx.fs`: the granted folders, a way to ask for one, and the files in them.                                                            | `hearthscale/roots/*`, and reads with `fs/*` and `vcs/*`.                                                  |
| `exec`            | `ctx.exec`: run a program in the sandbox, inside a mount.                                                                                              |                                                                                                            |
| `secrets`         | `ctx.secrets`, stored in the system keychain.                                                                                                          |                                                                                                            |
| `oauth`           | `ctx.oauth`: sign the user in to a service your app uses. See [Sign in to a service](/docs/developers/apps/sign-in).                                   |                                                                                                            |
| `notifications`   | `ctx.notify`.                                                                                                                                          |                                                                                                            |
| `sessions`        | `ctx.sessions`: the app's conversations and the ones it started in other apps.                                                                         | `hearthscale/sessions/*`: the app's conversations and projects.                                            |
| `sessions.create` | With `sessions`, allows creating conversations in other apps that have an agent. The user can narrow this grant per app. Also provides `ctx.projects`. |                                                                                                            |
| `catalogue`       | `ctx.capabilities`: search and call the tools other apps offer. An agent's `tool_search` and `tool_call` need no entry.                                |                                                                                                            |
| `readers`         | `ctx.readers`: read file formats for every app's `read` tool.                                                                                          |                                                                                                            |
| `surface`         | `ctx.surface`: drive the app's web page from a tool's function. See [Surface commands](/docs/developers/reference/surface).                            |                                                                                                            |
| `store`           | `ctx.store`: the app's JSON values. See [State and lifecycle](/docs/developers/apps/storage).                                                          | `hearthscale/store/*`, the same values.                                                                    |
| `events`          | `ctx.events`: send events to the app's views, or into a conversation.                                                                                  | The backend's events, as `hearthscale/events/event`.                                                       |
| `models`          | `ctx.models`: completions on the app's chat model, and which model runs each kind. See [Run models](/docs/developers/apps/models).                     | `hearthscale/models/*` and MCP sampling.                                                                   |
| `jobs`            | `ctx.jobs`: picture, music, speech, transcription and embedding jobs. See [Jobs](/docs/developers/apps/jobs).                                          | `hearthscale/jobs/*`.                                                                                      |
| `peers`           | `ctx.peers`: the app's rooms on other computers. See [Rooms](/docs/developers/apps/peers).                                                             | `hearthscale/peers/*`.                                                                                     |
| `terminals`       |                                                                                                                                                        | `hearthscale/terminals/*`: open and control the user's shell. The shell receives user keystrokes directly. |
| `files.open`      |                                                                                                                                                        | `openai/files/open`. See [Open files and links](/docs/developers/apps/files).                              |
| `surfaces.open`   |                                                                                                                                                        | `hearthscale/surfaces/open`: a surface or a conversation beside the view.                                  |

These APIs need no entry in `uses`: `ctx.assets`, `ctx.apps`, `ctx.settings` and `ctx.ask`. The exception is `ctx.assets.import`, which reads a mount and needs `roots`. `ctx.net` follows the environment's `network`. A view's slots, its tab's name, its modals, its widget state and its web page need no entry either.

Calls made inside a tool function must also respect its declared effects. Writing files, running programs and starting conversations require `mutating: true`. Network requests require `outbound: true`. See [Calls inside a tool's function](/docs/developers/reference/context#inside-a-tool-body).

## Declare network hosts (`environment.network`) {#declare-hosts}

```json
"environment": { "kind": "process", "network": ["api.example.com"] }
```

`environment.network` lists the hosts your backend, bundled MCP servers, views and web pages may contact. Each host appears on the enable card. See [Network](/docs/developers/apps/environment#network) for supported host patterns.

- The backend reaches the hosts through `ctx.net`, and Hearthscale relays the requests.
- The Marketplace scan checks your code against the list.
- A backend with no `network` reaches nothing through `ctx.net`.

Programs started by the backend can access:

- hosts in `environment.network`, unless the calling tool has `outbound: false`
- hosts already allowed for the conversation
- every address at Full access, except the platform's own port

## Ask the user for a folder {#ask-for-a-folder}

An agent works in its [roots](/docs/developers/apps/roots). To use another folder, your backend requests access and receives a mount object containing `handle`, `path` and `mode`. Pass its handle to file APIs as `root`, with a path relative to the mount. The example needs both `roots` and `store` in `uses`.

```javascript
const mount = await ctx.roots.request('The documents to answer questions from', 'folder');
if (mount === null) return 'No folder was chosen.';
await ctx.store.set('documents', mount.handle);
return 'The documents folder is chosen.';
```

The user chooses a folder on the request card. Hearthscale saves the grant and returns the corresponding mount. The backend restarts with that mount after its active calls and folder requests finish, so the requesting call cannot use it yet. Use the saved handle in a later call:

```javascript
const root = await ctx.store.get('documents');
if (typeof root !== 'string') return 'Choose the documents folder first.';
const listing = await ctx.fs.list({ root, path: '' });
```

Requests from a tool with `mutating: true` grant read-write access. Other requests grant read-only access.

Treat `null` as a refusal: the user said no, closed the card, or left it unanswered for 10 minutes. Do not substitute another folder.

- A card raised inside a tool call of a conversation while no window is open waits, with no time limit, until a window opens and the user answers.
- A card raised outside a conversation's tool call, such as from a timer of yours, always expires after 10 minutes.

## Permission levels {#levels}

A call runs at the level of the conversation's app.

- In a turn, that is the app whose conversation it is.
- Outside a turn, it is the app the user acts in, such as the app whose view the user clicked, or the app whose backend calls.

A headless app or a connector in the call chain adds no level. A call that a [program](/docs/developers/apps/agent#programs) makes, or that a tool's function makes through `ctx.capabilities.call`, runs under the call that made it, at the same level and by the same rules as any other call. A [helper](/docs/developers/apps/agent#helpers) is a conversation of the same app, at the same level. A card it raises shows on the composer of the conversation that started it.

The user sets a global level under **Settings → Permissions**. They can give an app with an agent a level of its own: on the app's settings page, in its group under **Settings → Permissions**, or with the level switch on its composer.

### Supervised

Supervised shows an approval card describing each action that needs permission:

- a tool that changes something or sends data out, unless the user allowed it always
- a path outside the roots
- a write into a read-only root
- a command where no sandbox is enforced
- access blocked by the sandbox during a command or program
- a connector whose tools changed
- a view that opens a terminal, and each line it types
- a click in a view that changes something or sends data out

These run without a card: reads inside the agent's roots, writes inside a folder it may write, commands inside an enforced sandbox, and the tools the user allowed always.

### Auto

Auto shows no permission cards. Actions that require approval under Supervised are reviewed by the Utility model. If the review refuses an action or returns no answer, the call fails with a reason the agent can read. Auto is unavailable when no model can perform the review.

What Supervised runs without a card runs without a review. A click in a view is the user's own act, and runs without a review.

### Full access

Full access allows actions that would need approval under Supervised, without a card or review. Commands and programs still use the sandbox where it is available. They can contact any address except the platform's own port. Access blocked by the sandbox is allowed for later runs in the same conversation, subject to the limits below. Without an enforced sandbox, agent commands run with the user's access.

### Limits below Bypass all permissions

At every level below [Bypass all permissions](#bypass), three limits hold for the agent's file tools and for every fenced command and program:

- no read or write of Hearthscale's state in its data root, such as its conversations, settings, grants and logs
- no read of a folder that holds credentials or a browser profile
- no connection to Hearthscale's port on this computer

Hearthscale refuses such a file tool call with an error and no card, and the sandbox keeps a fenced process out. The agents' workspaces and memory notes are in the data root too, and the agent reaches them as usual. An app's `data` folder belongs to its backend and its programs, and the agent's file tools do not reach it.

Where no sandbox is enforced, an agent's command runs with the user's own access, and these limits do not hold for it. Supervised asks for approval, Auto reviews the command, and Full access runs it. Auto also rejects commands matching its checks for keychain access, platform connections or invocation of `hearthscale`.

A lower level applies at once to new connections. When the level drops below Full access, a fenced command or program that still runs opens new connections only to the hosts allowed for it. A connection it opened before stays open until it ends.

### Apps with no agent

An app with no agent has no level of its own. Its backend and its views run what its enable card listed and the user's grants cover. Hearthscale refuses anything else with an error.

The programs its backend runs outside another app's call follow the global level. At Full access, these programs can contact any address except the platform's own port. If the sandbox blocks a path or host, Supervised asks for approval, Auto reviews the request, and Full access permits it for the app's later programs, subject to the limits above.

:::figure{caption="A tool call under Supervised. The card names the app, the tool and the package that offers it, and shows the call's arguments. More contains the option to always allow the tool."}
![A permission card docked on the composer of a Caller conversation, under the turn's rows: Let Caller use Remember?, Caller wants to use Remember from Scratch board, the argument text Water the tomatoes on Friday, and More, Not now and Allow once.](/docs/images/dev-connector-card.jpg)
:::

### Bypass all permissions {#bypass}

```sh
hearthscale level <app> bypass --confirm
```

The fourth level gives an app's agent all the access the user has: no card, no review, and no sandbox for the agent's commands and the backend's programs. The user chooses it for one app only, on the app's settings page, after a warning. The level menu in the app's group under **Settings → Permissions** and the composer's level switch offer the other levels, and mark an app at this level with a warning sign. The CLI sets it with the command above.

At this level, the agent's commands and the programs the app's backend runs with `exec` run outside the sandbox, with the user's own access. No permission check stops a call: the protection of Hearthscale's data folder, the refusal of credential folders and the sandbox's folder tiers do not apply. A view's terminal and a connector's changed tools run with no card and no review. Hearthscale still writes every call to the authority log.

Beyond those programs, this level does not change what protects the user from an app's code. App backends, MCP servers and connectors still run in their environments, and views and web pages stay in their browser sandboxes. App code cannot select this level.

### Tool calls from a click in a view {#a-click-in-a-view}

A click inside a view counts as a user action. For a tool that changes something or sends data out, Full access and Auto allow the call; Supervised asks for each call unless an existing grant covers it. Tools with neither effect run without a card. A tool that changes something or sends data out runs only on a click. Without a click, Hearthscale refuses the view's call with an error.

A tool that only the app's views may call, and a tool of the app's bundled MCP server, run at every level on a click in a view outside a conversation, such as a view that fills a tab. The user accepted these tools with the app.

The card uses the tool's `title` from the manifest and quotes the label the view sends with the call ("The button said: Send thanks"). See [Call a tool](/docs/developers/views#tools).

## Questions the user answers at every level {#asks-at-every-level}

Some questions ask for input only the user can give, so Hearthscale asks them at every level:

- **A folder or a file.** `ctx.roots.request` raises a card with the picker. See [Ask the user for a folder](#ask-for-a-folder).
- **A sign-in.** `ctx.oauth.login` raises a card that names the service and the scopes. See [Sign in to a service](/docs/developers/apps/sign-in).
- **Your own questions.** Declare a kind under `asks` with the title its card shows. Then call `ctx.ask({ kind, text })` from inside a tool call of a conversation's turn. Anywhere else, the call is refused. The card shows the title, your text and a **Done** button. `ctx.ask` returns `allow: true` when the user clicks **Done**, and `allow: false` if the card closes another way. It grants no permission. Use it for a handoff, such as a step the user completes in your view.
- **The agent's questions.** An agent that names `ask` puts a question on a card, with up to four choices. The user answers with one, or in their own words. The answer grants nothing, and the question never expires. See [Ask the user a question](/docs/developers/apps/agent#questions).

## Ask for input with a form {#forms}

Your app's MCP server can request a form with `elicitation/create` or OpenAI's `openai/elicitation/create`. Hearthscale shows the form at every permission level, in the requesting conversation or over the window. It supports MCP form fields and OpenAI's extensions:

- text fields with email, URL, date and date-time formats, patterns and length limits; numeric fields; switches
- single-choice buttons, or rows for options with images; multiple-choice fields; suggested values; free-text answers
- resources from the server's options, or user-selected files and folders returned to the server as `file:` addresses

A field's description shows in a tooltip. After the user clicks **Send**, validation errors appear below the affected fields. If Hearthscale refuses the submission, the card shows the error and stays open. Forms containing unsupported fields offer only **Not now**.

A resource whose `_meta["openai/preview"]` names a tool or a resource has a **Preview** button. Hearthscale runs that tool as the user's act, or reads that resource, and the card shows the tool's view or the text. Preview images must use `data:` URLs.

A form belongs to the tool call that asked for it. Hearthscale cancels a form that comes while none of the server's calls runs. It also cancels a form in a conversation that an app's backend started, because no user is there to answer.

## Handle a refusal {#respect-the-decision}

Your app must handle denied or cancelled requests and unavailable namespaces as normal outcomes.

Keep secrets out of your views. A view reaches its backend through its tools, and Hearthscale knows which app is calling. A path mentioned in a prompt is not proof that the app may read it. A permission level controls what happens in conversations. It never lets an app enable another app, attach a connector or approve a Server connection.
