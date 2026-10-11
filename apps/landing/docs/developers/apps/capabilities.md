---
title: Share tools with other apps
description: Offer your app's tools and skills to other apps, and use the tools other apps offer.
---

Offer tools and skills through `capabilities`. Other apps discover and call
them without importing your code. Calls use the caller's permission level.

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

## Call other apps' tools from the backend

Declare `catalogue` in `uses`:

```javascript
const found = await ctx.capabilities.search('mail by subject');
const { text, structured, assets } = await ctx.capabilities.call(
  'mail_search',
  { query: 'invoice' },
  { signal: run.signal },
);
```

`search(queries, limit?)` returns definitions. `call` returns text, structured
data and assets, rejecting failures with a reason. Your app holds returned
assets until released. Agent `tool_search` and `tool_call` need no `uses`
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

Shared tools expose no conversations, store, secrets or model context.
An app may separately access conversations it started through `ctx.sessions`,
subject to its namespaces and grants. Offered tools run in their owner's
environment under the user's permissions.
