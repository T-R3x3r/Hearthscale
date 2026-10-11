---
title: Share tools with other apps
description: Offer your app's tools and skills to other apps, and use the tools other apps offer.
---

Apps share tools and skills with each other. Your app offers them under `capabilities`, and other apps' agents search for them and call them. A call always runs as the calling app, under the user's permission rules. No import or setup is needed.

Hearthscale builds the list of tools an agent can find from:

- the manifests of the installed apps, and the tools of their MCP servers
- the tools of the connectors
- the Marketplace's listings

Only a tool that reaches the calling app can be called. The user decides what reaches each app:

- An app with a surface in the rail or a tab offers its tools to every app.
- A headless app offers its tools to the apps it is attached to. It is attached to every app with an agent until the user switches it off on either app's settings page. See [Build a headless app](/docs/developers/extensions/headless).
- A connector's tools reach the apps the user attached it to.

## Offer a tool to other apps {#offer-a-tool}

List the tool's name under `capabilities.tools`. Other apps see it as `<app id>_<name>`:

```json title="app.json"
"tools": [
  {
    "name": "search",
    "title": "Search mail",
    "description": "Finds mail by words in the subject.",
    "input": {
      "type": "object",
      "properties": { "query": { "type": "string", "description": "Words to look for" }, "limit": { "type": "number" } },
      "required": ["query"]
    },
    "output": {
      "type": "object",
      "properties": { "hits": { "type": "array", "items": { "type": "string" } } },
      "required": ["hits"]
    },
    "mutating": false,
    "outbound": false
  }
],
"capabilities": { "tools": ["search"] }
```

Your app runs the tool in its environment, and the caller gets the tool's result. In the tool's function, `run.context` names the caller: the app whose agent asked is on the `chain`, so the function can act on it.

Each offered tool is a consent fact, `capability:tool:<name>`, which the user agrees to when they enable your app. Every offer is public on the Marketplace card.

You offer a tool of your app's [MCP servers](/docs/developers/apps/mcp#tools) the same way: list it by the name its server gives it, such as `cad.library`. Other apps see it under the name your agent uses for it, such as `bits-and-bolts_cad_library`. A tool you do not list reaches only your app.

## Show a view and offer skills {#views-and-skills}

```json
"capabilities": { "tools": ["search"], "skills": ["skills"] }
```

If an offered tool's `view` names a view surface placed `inline`, its result shows in that view, under the call in the calling app's conversation. See [Views under a result](/docs/developers/views/display#result).

`capabilities.skills` names folders of skills that other apps' agents carry next to their own skills and read as text. See [Skills](/docs/developers/extensions/skills).

## Use tools other apps offer {#reach-what-other-apps-offer}

```json
"agent": { "tools": ["tool_search", "tool_call"] }
```

An agent that names these two tools reaches every tool that other apps share with it.

| Tool          | What it does                                                                                                                                                                                                                                                                                            |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tool_search` | Finds tools by what they do, and returns each one's whole definition. It never asks the user.                                                                                                                                                                                                           |
| `tool_call`   | Calls one or more tools by name, each with its arguments: other apps' offered tools, from their backends or their MCP servers, and the tools of the connectors the user attached to this app. A tool needs no search first. If a tool does not reach this app, the call returns an error that says why. |

A definition is the tool's description, its input with one field to a line and each field's description, and the type of its structured result:

```text
// Finds mail by words in the subject.
mail_search(input: {
  // Words to look for
  query: string;
  limit?: number;
}): {
  hits: string[];
}
```

The model can call a found tool at once, through `tool_call` or from a [program](/docs/developers/apps/agent#programs), where it is `tools["mail_search"]`. The tools offered to the model never change during a conversation, so the start of the prompt stays the same and the model can reuse its work. Under **Details**, the context ring lists the tools the conversation found, after "Found".

A call runs at this app's permission level, with this app as the caller. The app that offers the tool adds no level. A tool that changes something or sends data out asks under Supervised, like the app's own tools, and a connector's tool always counts as sending data out. See [Permission levels](/docs/developers/apps/permissions#levels).

## How the prompt lists other apps' tools

The model's prompt lists the tools it can reach. If the definitions of every tool the app can call fit in a small share of the context window, the prompt holds them whole. If not, it lists each tool as one line with its signature and result type, such as `browser_navigate(url: string)`, then names alone, then a count per source.

Hearthscale checks every call against the tool's current schema. It refuses arguments that do not fit, such as those of a tool that changed since it was found, and returns the definition as it is now, so the next call can fix them. A model that calls a tool by its name, without `tool_call`, gets the same call. When a connector is attached, an app enabled or a tool changed during a conversation, the next turn tells the model.

When the apps in the window's tiles change, the message that starts the next turn also names their tools, and those of the headless apps. The model can then call them on what the user sees without a search. Each app's tools take one line each, with the name, the first sentence of the description and the arguments in words, in the order `capabilities.tools` lists them. Each app's first tool comes before any app's second. Past a small share of the window, the rest go by name only.

Put the tools an agent needs most first in `capabilities.tools`, and start each description with a sentence that says what the tool does. These lines are never part of the start of the prompt, and they stay after their message. So when the user switches tabs or opens another app, the model can still reuse its work.

## Call other apps' tools from the backend

```javascript
const found = await ctx.capabilities.search('mail by subject');
const { text, structured, assets } = await ctx.capabilities.call(
  'mail_search',
  { query: 'invoice' },
  { signal: run.signal },
);
```

A backend reaches the same tools with `catalogue` in `uses`. An agent's `tool_search` and `tool_call` need no entry in `uses`, and give the backend nothing.

- `search(queries, limit?)` returns the same definitions as `tool_search`.
- `call(name, input, { signal })` returns the tool's text, its structured result when it has one, and the assets it returned. Your app holds those assets until it releases them. A refused or failed call rejects with an error that says why.

A call made inside a tool's function runs under that call. It belongs to the same conversation and runs at the same level. Its entries show in the transcript under the call that made it, and it ends when that call ends. The signal can cancel it earlier.

A call made outside any tool's function, such as from `activate` or an event, belongs to no conversation:

- A tool that neither changes anything nor sends data out runs, and so does a tool the user allowed always.
- Any other tool is decided at this app's level. Full access and Bypass all permissions run it, Auto sends it to the review, and Supervised asks the user with a card.
- An app with no agent has no level, so such a call runs only a tool the user allowed always.

Calls nest three deep at most. Hearthscale refuses a call at the fourth level.

## Suggest a package to install {#suggest-a-package}

When the best match of an agent's `tool_search` query is a tool of a package that the Marketplace lists and the user has not installed, the user sees a chip in the conversation at once, never a card. The search tells the agent that the user can install the package. A call to a tool of such a package shows the same chip and returns an error. Installing the package shows its enable card first.

`recommends` in the manifest names packages the app works with. When the user installs the app from the Marketplace, Hearthscale offers each one, switched on. An installed recommended connector is attached to the new app.

## Limits of sharing between apps {#what-the-bus-is-not}

An app cannot read another app's conversations, store or secrets, and no app receives another app's context. An offered tool is the only way one app's code runs for another. It runs as the offering app's code, in its environment, in its MCP server or on its remote server, under the user's rules.
