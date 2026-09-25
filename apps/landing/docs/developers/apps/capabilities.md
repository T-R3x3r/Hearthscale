---
title: The capability bus
description: Offer tools, views and skills to other apps, and reach what other apps offer.
---

Apps reach each other over the capability bus. An app offers tools, views and skills under `capabilities`; every other app's agent finds them by searching, describes one before it calls it, and calls it with the person's consent rules, always as itself. Nothing is attached, imported or configured: the catalogue is the manifests of the enabled apps and the connectors the person attached.

## Offer a tool

List the tool's name under `capabilities.tools`. Other apps see it as `<app id>_<name>`:

```json title="app.json"
"tools": [
  { "name": "search", "title": "Search mail", "description": "Finds mail by words in the subject.", "input": { … }, "mutating": false, "outbound": false }
],
"capabilities": { "tools": ["search"] }
```

The app runs the tool in its own environment, and answers what the tool answers. The body's `run.context` names the caller: the app whose agent asked, on the `chain`, so a body can act on it.

An offered tool costs the person a consent fact at enable time, `capability:tool:<name>`, and every offer is public on the Marketplace card.

## Offer views and skills

`capabilities.views` declares pages that render a tool's result inline in another app's conversation; see [Views](/docs/developers/apps/views). `capabilities.skills` names folders of skills other apps' agents may read as text.

## Reach what other apps offer

An agent names the three bridge tools, and gets the whole bus:

```json
"agent": { "tools": ["tool_search", "tool_describe", "tool_call"] }
```

| Tool            | What it does                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------- |
| `tool_search`   | Finds tools by what they do: names and one line each. It never asks.                                 |
| `tool_describe` | Loads the full schema of found tools, so the model can call them. It never asks.                     |
| `tool_call`     | Calls one: an offered tool of another app, or a tool of a connector the person attached to this app. |

A call runs under this app's permission level with this app as the caller. A mutating or outbound tool asks under Supervised, like the app's own tools; a connector's tool asks the first time it changes something.

A backend reaches the same bus with `catalogue` in `uses`: `ctx.capabilities.search(queries, limit?)`, `describe(names)` and `call(name, input)`. Naming `tool_call` in an agent implies the namespace.

## Suggest a package

When an agent's `tool_search` finds nothing, and the Marketplace lists a package that offers what was asked for, the search answers the listing. The agent may suggest it; the person sees a chip in the conversation, never a card, and installing it shows the package's enable card first.

`recommends` in the manifest names packages the app works with. Installing the app from the Marketplace offers each one, on by default; an installed recommended connector is attached to the new app.

## What the bus is not

An app cannot read another app's conversations, store or secrets, and no app receives another app's context. An offered tool is the only way one app's code runs for another, and it runs in the offering app's environment, under the person's rules.
