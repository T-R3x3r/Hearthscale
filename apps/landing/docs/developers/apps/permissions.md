---
title: Permissions
description: Declare the APIs and network hosts your app needs, request folder access and handle permission decisions.
---

Declare the APIs and hosts your app needs in the manifest. Users review them
when enabling the app, then grant folders, connectors and tool access as needed.

## Declare platform APIs (`uses`) {#declare-namespaces}

```json
"uses": ["store", "roots"]
```

A call of an undeclared namespace rejects with `capability.denied` and the
entry it needs, from `ctx` and from a view alike. The
[Backend API](/docs/developers/reference/context) lists required namespaces
beside each method, and the [View bridge](/docs/developers/reference/bridge)
lists view requirements.

`ctx.assets`, `ctx.apps`, `ctx.settings`, `ctx.ask` and `ctx.surfaces` need no entry.
`ctx.assets.import` reads the `data` mount with no entry, and a folder the
user granted with `roots`. `ctx.net` follows `environment.network`
and `environment.listen`.
Slots, tab names, modals, widget state and web-page controls need no `uses` entry.

Inside tool functions, writes, programs and conversation creation also require
`mutating: true`; network requests require `outbound: true`. See
[Tool effects](/docs/developers/reference/context#inside-a-tool-body).

## Declare network hosts (`environment.network`) {#declare-hosts}

```json
"environment": { "kind": "process", "network": ["api.example.com"] }
```

These hosts cover the backend, bundled MCP servers, views and web pages, and
appear on the enable card. Without declared or granted hosts, `ctx.net` cannot
connect. See [Host patterns](/docs/developers/apps/environment#network).

Backend programs can reach declared hosts unless the calling tool is not
outbound, and hosts already allowed for the conversation. At Full access they
can reach every address except Hearthscale's port.

## Ask the user for a folder {#ask-for-a-folder}

Declare `roots` and `store`, then request and save a mount handle:

```javascript
const mount = await ctx.roots.request('Documents to answer questions from', 'folder');
if (mount === null) return 'No folder was chosen.';
await ctx.store.set('documents', mount.handle);
```

The backend restarts with the mount after active calls and folder requests
finish. Use it in a later call, not the requesting call:

```javascript
const root = await ctx.store.get('documents');
if (typeof root !== 'string') return 'Choose the documents folder first.';
const listing = await ctx.fs.list({ root, path: '' });
```

A `mutating` tool requests read-write access; otherwise the mount is read-only.
`null` means refusal, dismissal or timeout. Never substitute another folder.
Cards expire after ten minutes, except those raised in a conversation while
no window is open: those wait for the user to open a window and answer.

## Permission levels {#levels}

Calls, nested tool calls, programs and helpers use the conversation's app
level. A connector or headless app in the chain adds no level. Outside a
turn, the initiating app supplies the level.

### Supervised

Actions beyond granted access ask the user. Reads and writes within allowed
folders, sandboxed commands and always-allowed tools run immediately.

### Auto

Actions allowed at Supervised run immediately. Other actions go to the Utility
model; refusal or review failure fails the call with a reason. Without a
review model, Auto is unavailable. User clicks follow the rules below.

### Full access

Actions run without approval or review. Commands stay sandboxed where
available, with access to every address except Hearthscale. Approved blocked
paths become available for later runs. Without a sandbox, commands run with
the user's access.

### Limits below Bypass all permissions

File tools and sandboxed programs cannot access Hearthscale's state,
credential or browser-profile folders, or Hearthscale's port. Workspace and
memory roots remain accessible; an app's data folder is available to the app's
backend and programs, not agent file tools.

These limits do not hold for unsandboxed commands. Supervised asks, Auto checks
and reviews, and Full access runs them. Auto immediately rejects commands
matching its keychain, platform-connection or `hearthscale` checks.

Lowering the level restricts new connections immediately. Existing connections
stay open and approved hosts remain accessible. See the
[user permission guide](/docs/app/settings/permissions) for sandbox limitations.

### Apps with no agent

Their backend and views use only declared and granted access. Their programs,
when outside another app's call, follow the global level for blocked paths
and hosts. Approved access applies to later programs of that app.

:::figure{caption="A tool call under Supervised. The card names the app, the tool and the package that offers it, and shows the call's arguments. More contains the option to always allow the tool."}
![A permission card docked on the composer of a Caller conversation, under the turn's rows: Let Caller use Remember?, Caller wants to use Remember from Scratch board, the argument text Water the tomatoes on Friday, and More, Not now and Allow once.](/docs/images/dev-connector-card.jpg)
:::

### Bypass all permissions {#bypass}

```sh
hearthscale level <app> bypass --confirm
```

Only the user can enable this for an individual app, after a warning. It
removes permission checks and runs agent commands and backend programs
without a sandbox. It also removes the state and credential protections.
Calls still appear in the authority log.

App code cannot select this level. Backend isolates, MCP environments and
browser sandboxes otherwise remain in place.

### Tool calls from a click in a view {#a-click-in-a-view}

Mutating or outbound tools require a click. Supervised asks unless an existing
grant covers the call; Auto and Full access allow it. Read-only calls need
no card.

Outside a conversation, tools reserved for the app's views and the app's bundled
MCP tools run on a click at every level, as accepted when enabling the app.
The card uses the tool's title and the view's action label. See
[Call a tool](/docs/developers/views#tools).

## Questions the user answers at every level {#asks-at-every-level}

Folder picks, OAuth sign-ins and questions need user input at every level.
They grant no unrelated access.

So do the cards that only a user's click or key press in your app can
raise: a [model to install](/docs/developers/apps/models#install), an
[account to add](/docs/developers/apps/accounts), a [server the user
names](/docs/developers/apps/environment#hosts-the-user-names) and a
[device a view opens](/docs/developers/views/devices#pick). Outside such a
call, the request is refused.

For a handoff, declare a kind under `asks`, then call `ctx.ask({ kind, text })`
inside a conversation tool call. It returns `allow: true` for **Done** and
`false` for other dismissals. Calls outside a conversation turn are refused.
For agent questions with choices, use [`ask`](/docs/developers/apps/agent#questions).

## Ask for input with a form {#forms}

MCP servers can request `elicitation/create` or `openai/elicitation/create`.
Forms support text, numbers, switches, single or multiple choices, suggested
values, free text and resource/file picks. Selected files and folders return
as `file:` addresses. Descriptions appear in tooltips; validation errors keep
the form open. Unsupported fields leave only **Not now** available.

`_meta["openai/preview"]` on an option resource adds a preview from a tool or
resource. Preview tools run as user actions; preview images require `data:` URLs.

A form needs an active server tool call. It is cancelled otherwise, and in
backend-started conversations with no user to answer.

## Handle a refusal {#respect-the-decision}

Handle denied, cancelled and unavailable access as normal outcomes. Keep
secrets in the backend. A path in a prompt grants no access, and a permission
level cannot enable apps, attach connectors or approve Server connections.
