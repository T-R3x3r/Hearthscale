---
title: The capability bus
description: Offer tools and skills to other apps, and reach what other apps offer.
---

Apps reach each other over the capability bus. An app offers tools and skills under `capabilities`; other apps' agents find them by searching and call them with the person's consent rules, always as themselves. The catalogue is read from the manifests of the installed apps, the tools of their MCP servers and of the connectors, and the Marketplace's listings, and only a tool that reaches the calling app can be called. Nothing is imported or configured, and the person decides what reaches each app:

- An app, with a surface in the rail or a tab, offers its tools to every app.
- A headless app offers its tools to the apps it is attached to. It is attached to every app with an agent until the person switches it off on either app's settings page; see [Build a headless app](/docs/developers/extensions/headless).
- A connector's tools reach the apps the person attached it to.

## Offer a tool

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

The app runs the tool in its own environment, and answers what the tool answers. The body's `run.context` names the caller: the app whose agent asked, on the `chain`, so a body can act on it.

An offered tool costs the person a consent fact at enable time, `capability:tool:<name>`, and every offer is public on the Marketplace card. A tool of your app's own [MCP servers](/docs/developers/apps/mcp#tools) is offered the same way: list it by the name its server gives it, such as `cad.library`. Other apps see it by the name your own agent calls it, such as `bits-and-bolts_cad_library`. A tool you do not list reaches only your own app.

## Views and skills

An offered tool whose `view` names a view surface placed `inline` shows its result in that view, under the call in the calling app's conversation; see [Views under a result](/docs/developers/views/display#result). `capabilities.skills` names folders of skills that other apps' agents carry next to their own and read as text; see [Skills](/docs/developers/extensions/skills).

## Reach what other apps offer

An agent names the two bridge tools, and gets the whole bus:

```json
"agent": { "tools": ["tool_search", "tool_call"] }
```

| Tool          | What it does                                                                                                                                                                                                                                                                                       |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tool_search` | Finds tools by what they do, and answers each one's whole definition. It never asks.                                                                                                                                                                                                               |
| `tool_call`   | Calls tools by name, one or more, each with its arguments: the tools other apps offer, from their backends or their MCP servers, and tools of the connectors the person attached to this app. A tool needs no search first. A tool that does not reach this app is refused, in words that say why. |

A definition is the tool's description, its input one field to a line with each field's description, and the type of its structured result:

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

The model can call a found tool at once, through `tool_call` or from a [program](/docs/developers/apps/agent#programs), where it is `tools["mail_search"]`. The tools the model is offered never change during a conversation, so the start of the prompt stays the same and the model can reuse its work. The context ring's harness view lists the tools the conversation found.

The model's prompt lists the tools it can reach. When the definitions of every tool the app can call fit a small share of the window, the prompt holds them whole; otherwise each is one line with its signature and result type, such as `browser_navigate(url: string)`, then names alone, then a count per source. Every call is checked against the tool's current schema: arguments that do not fit, such as those of a tool that changed since it was found, are refused with the definition as it is now, and the next call can fix them. A model that calls a tool by its name, without `tool_call`, gets the same call. When a connector is attached, an app enabled or a tool changed during a conversation, the next turn tells the model.

When the apps the window shows in its tiles change, the message that starts the next turn also names their tools, and those of the headless apps, so the model can call them on what the person sees without a search: each app's tools one line each, with the name, the first sentence of the description and the arguments in words, in the order `capabilities.tools` lists them. Each app's first tool comes before any app's second, and past a small share of the window the rest go by name. Put the tools an agent needs most first in `capabilities.tools`, and start each description with a sentence that says what the tool does. These lines are never part of the start of the prompt and stay after their message, so a person who switches tabs or opens another app leaves the model's reuse of its work intact.

A call runs at this app's permission level with this app as the caller; the app that offers the tool brings no level of its own. A tool that changes something or sends data out asks under Supervised, like the app's own tools, and a connector's tool always reaches out. See [the permission levels](/docs/developers/apps/permissions#levels).

A backend reaches the same bus with `catalogue` in `uses`. An agent's `tool_search` and `tool_call` need no entry in `uses`, and give the backend nothing.

```javascript
const found = await ctx.capabilities.search('mail by subject');
const { text, structured, assets } = await ctx.capabilities.call(
  'mail_search',
  { query: 'invoice' },
  { signal: run.signal },
);
```

`search(queries, limit?)` answers the same definitions as `tool_search`. `call(name, input, { signal })` answers the tool's text, its structured result when it has one, and the assets it answered, which this app holds until it releases them; a refused or failed call rejects with the words.

A call made inside a tool body runs under that call. It belongs to the same conversation and runs at the same level, its entries show in the transcript under the call that made it, and it ends when that call ends; the signal can cancel it earlier. A call made outside any tool body, such as from `activate` or an event, belongs to no conversation. A tool that neither changes anything nor sends data out runs, and so does one the person allowed always. Any other tool is decided at this app's level: Full access and Bypass all permissions run it; Auto sends it to the review; Supervised asks the person with a card. An app with no agent has no level, and such a call runs only a tool the person allowed always. Calls nest three deep at most: a call at the fourth level is refused.

## Suggest a package

When the best match of an agent's `tool_search` query is a tool of a package the Marketplace lists and the person has not installed, the person sees a chip in the conversation at once, never a card, and the search tells the agent that the person can install it. A call to a tool of such a package shows the same chip and is refused in words. Installing it shows the package's enable card first.

`recommends` in the manifest names packages the app works with. Installing the app from the Marketplace offers each one, on by default; an installed recommended connector is attached to the new app.

## What the bus is not

An app cannot read another app's conversations, store or secrets, and no app receives another app's context. An offered tool is the only way one app's code runs for another, and it runs as the offering app's, in its environment, in its MCP server or on its remote server, under the person's rules.
