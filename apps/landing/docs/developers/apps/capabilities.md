---
title: The capability bus
description: Offer tools, views and skills to other apps, and reach what other apps offer.
---

Apps reach each other over the capability bus. An app offers tools, views and skills under `capabilities`; other apps' agents find them by searching and call them with the person's consent rules, always as themselves. The catalogue is the manifests of the enabled apps and the connectors the person attached. Nothing is imported or configured, and the person decides what reaches each app:

- An app with a main view offers its tools to every app.
- A plugin offers its tools to the apps it is attached to. It is attached to every app with an agent until the person switches it off on that app's settings page; see [Build a plugin](/docs/developers/extensions/plugins).
- A connector's tools reach the apps the person attached it to.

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

| Tool            | What it does                                                                                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `tool_search`   | Finds tools by what they do: each with its signature and one line. It never asks.                                                                                           |
| `tool_describe` | Loads the full schema of found tools, when the signature does not say enough. It never asks.                                                                                |
| `tool_call`     | Calls one: an offered tool of another app, or a tool of a connector the person attached to this app. A tool that does not reach this app is refused, in words that say why. |

The model's prompt lists the tools it can reach, each as a signature such as `browser_navigate(url: string)`. When the schemas of every tool the app can call are small, the prompt holds them whole. A call is checked against the tool's current schema, so no describe is needed first: arguments that do not fit are refused with the whole schema, and the next call can fix them. A model that calls a tool by its name, without `tool_call`, gets the same call. When a connector is attached or an app enabled during a conversation, the next turn tells the model what it can call now.

A call runs at this app's permission level with this app as the caller; the app that offers the tool brings no level of its own. A tool that changes something or sends data out asks under Supervised, like the app's own tools, and a connector's tool always reaches out. See [the permission levels](/docs/developers/apps/permissions#levels).

A backend reaches the same bus with `catalogue` in `uses`: `ctx.capabilities.search(queries, limit?)`, `describe(names)` and `call(name, input)`. Naming `tool_call` in an agent implies the namespace.

## Suggest a package

When an agent's `tool_search` finds only tools of a package the Marketplace lists and the person has not installed, the person sees a chip in the conversation at once, never a card, and the search tells the agent that the person can install it. Installing it shows the package's enable card first.

`recommends` in the manifest names packages the app works with. Installing the app from the Marketplace offers each one, on by default; an installed recommended connector is attached to the new app.

## What the bus is not

An app cannot read another app's conversations, store or secrets, and no app receives another app's context. An offered tool is the only way one app's code runs for another, and it runs in the offering app's environment, under the person's rules.
