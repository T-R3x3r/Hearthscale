---
title: Share tools with other apps
description: Offer your app's tools, skills and events to other apps, use the tools other apps offer, and hand them files.
---

Offer tools, skills and events through `capabilities`. Other apps discover
and call your tools without importing your code, and hear your events.
Calls use the caller's permission level.

- Apps with rail or tab surfaces offer tools to every app.
- Headless apps offer tools to attached apps, initially every app with an agent.
- Connectors offer tools only to apps the user attaches them to.

## Offer a tool to other apps {#offer-a-tool}

Declare the tool, then list its name:

```json
"capabilities": { "tools": ["search"] }
```

Other apps see `<app id>_<name>`. The tool runs in your environment and can
inspect the caller through `run.context`. Users approve shared tools on the
enable card; they also appear on the Marketplace listing.

For [MCP tools](/docs/developers/apps/mcp#tools), list the original server name,
such as `cad.library`. Omitted tools stay private to your app.
See [Build a tool](/docs/developers/apps/tools) for the definition and backend.

## Share result views and skills {#views-and-skills}

```json
"capabilities": { "tools": ["search"], "skills": ["skills"] }
```

An offered tool's `inline` view appears in the caller's conversation.
`capabilities.skills` exposes skill folders to other agents. See
[result views](/docs/developers/views/display#result) and
[skills](/docs/developers/extensions/skills).

## Offer events to other apps {#offer-events}

An event tells other apps that something happened in yours, such as a note
saved or a mail received. Declare each event with a name, what it means
and a JSON Schema of its data:

```json title="app.json"
"capabilities": {
  "events": [
    {
      "name": "note-saved",
      "description": "Fires when the user saves a note.",
      "data": {
        "type": "object",
        "properties": { "id": { "type": "string" }, "title": { "type": "string" } },
        "required": ["id", "title"]
      }
    }
  ]
}
```

Then publish it from the backend:

```javascript
await ctx.events.publish('note-saved', { id: note.id, title: note.title });
```

`ctx.events.publish` exists when the manifest offers at least one event,
with no `uses` entry. Hearthscale checks the data against the event's
schema and refuses data that does not match, or that is over 64 KiB as
JSON, with the reason. An app publishes at most 50 events a second; past
that, `publish` rejects with the reason and nothing is sent. Each enabled app whose manifest declares an
[`event` trigger](/docs/developers/apps/triggers#event) for your app and
event hears it, and its backend starts when it is stopped. An app that is
not installed, not switched on or cannot run hears nothing.

The enable card lists each offered event, such as **Tells your other apps
about its event “note-saved”**. A search of the catalogue finds offered events
with the trigger that hears them, so an agent or another app finds them
as it finds tools. The `event` name is lowercase kebab-case, and is not the
name of one of the app's tools.

## Hand a file to another app {#hand-off}

Your app can open a file or an asset it holds in another app's view, such
as a mail's attachment in a PDF viewer. The other app gets a separate
reference to it. See [Hand a file to another app](/docs/developers/apps/files#hand-off).

## Use tools other apps offer {#reach-what-other-apps-offer}

```json
"agent": { "tools": ["tool_search", "tool_call"] }
```

`tool_search` finds definitions without asking the user. `tool_call` calls one
or more tools with arguments; no prior search is required. Unavailable tools
return an explanation. Found tools are also callable as `tools['mail_search']`
in [programs](/docs/developers/apps/agent#programs).

The initial model tool list stays fixed; discovered tools use these entrypoints.
The context ring's **Details → Found** lists them. Mutating or outbound calls
follow the caller's [permission level](/docs/developers/apps/permissions#levels).
Connector calls always count as outbound.

## How the prompt lists other apps' tools

Definitions shrink to signatures, names or source counts when the catalogue
exceeds its context allowance. Calls are validated against the current schema;
a mismatch returns an error and the updated definition.

The next turn reports tool availability changes and tools from apps visible
in tiles. Put frequently used tools first in `capabilities.tools` and begin
each description with its purpose. The list takes one tool per app before
second tools. Updates append to preserve earlier prompt content for caching.

## Call other apps' tools from the backend {#backend}

Declare `catalogue` in `uses`:

```javascript
const found = await ctx.capabilities.search('mail by subject');
const { text, structured, assets } = await ctx.capabilities.call(
  'mail_search',
  { query: 'invoice' },
  { signal: run.signal },
);
```

`search(queries, limit?)` returns definitions, and the events apps offer
with the trigger that hears each. `call` returns text, structured data and
assets, rejecting failures with a reason. Your app holds returned assets
until released. Agent `tool_search` and `tool_call` need no `uses`
entry and grant no backend access.

Nested calls share their parent call's conversation, level, transcript and
lifetime. The signal can cancel earlier. Nesting is limited to three levels.

Outside a tool function, calls have no conversation. Read-only, non-outbound
calls and lasting grants run immediately. Others follow the app's level:
Supervised asks, Auto reviews, Full access and Bypass allow. Apps without an
agent need a lasting grant for mutating or outbound calls.

## Suggest a package to install {#suggest-a-package}

When search finds a matching uninstalled Marketplace package, Hearthscale
shows an install chip. Calling its tool shows the same chip and returns an
error. Installation still requires reviewing access.

List companion packages in `recommends` to offer them during installation.
Recommended connectors attach to the installed app.

## Limits of sharing between apps {#what-the-bus-is-not}

Shared tools and events expose no conversations, store, secrets or model
context.
An app may separately access conversations it started through `ctx.sessions`,
subject to its namespaces and grants. Offered tools run in their owner's
environment under the user's permissions.
