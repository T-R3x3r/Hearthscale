---
title: Build a headless app
description: Offer tools and skills to the apps that have an agent, with no rail button and no tab of your own.
---

A headless app is an app with no surface in the rail or a tab: no rail button and no tab of its own. The views it draws under its tool results do not change that. It offers what it has under `capabilities`, and the agents of the apps it is attached to find and call it. The app whose agent calls it supplies the conversation and the model.

Use one for a reusable capability such as a document converter, a local index or a service integration. It uses the same folder, the same backend and the same manifest as any app.

## Turn the greeting example into a headless app

Start from the [first app](/docs/developers/start/first-app), in a folder named `greeting-tools`, and keep its `backend.js`. Use this manifest:

```json title="app.json"
{
  "id": "greeting-tools",
  "name": "Greeting tools",
  "version": "0.1.0",
  "api": 6,
  "description": "Greeting tools for other apps.",
  "environment": { "kind": "process" },
  "tools": [
    {
      "name": "greet",
      "title": "Greet",
      "description": "Composes a greeting for a name.",
      "input": {
        "type": "object",
        "properties": { "name": { "type": "string", "description": "The name to greet." } },
        "required": ["name"]
      },
      "mutating": false,
      "outbound": false
    }
  ],
  "capabilities": { "tools": ["greet"] }
}
```

It declares no `surfaces`, so it is headless, and no `agent`, because the agents that call it are other apps'. The offered tool reaches other apps as `greeting-tools_greet`.

## Link it

In the folder, run `hearthscale dev .` and answer the card. The app is enabled at once. It has no rail button: find it under **Settings**, in the **Apps** group, where its page shows its kind, **Headless app**, what it offers and the apps it is attached to.

:::figure{caption="A headless app's settings page: its kind, what it offers, and the apps it is attached to."}
![The settings page of Greeting tools: State Enabled, Kind Headless app, linked from a development folder, agreed to offer its tool Greet to other apps, and Attached to Caller with its switch on.](/docs/images/dev-headless.jpg)
:::

## Call it from an app

An enabled headless app is attached to every app with an agent, and an app with an agent that is enabled later is attached to every enabled headless app. The person switches one attachment off on either app's settings page: under **Headless apps** on the app's page, or under **Attached to** on the headless app's page. An attached app whose agent names `tool_search` and `tool_call` reaches what the headless app offers; a call from an app it is not attached to is refused, in words the agent can pass on.

In the conversation of an app whose agent names both tools, ask:

> Use tool_search to find a tool that composes a greeting, then call it through tool_call to greet Morgan.

The agent searches the bus, which answers the tool's definition, and calls `greeting-tools_greet`. The transcript shows the call under the agent's own tools; the headless app's backend runs it in its own environment.

## Views and skills

A tool's result can show in a view under the call, in the conversation of whichever app called it: declare a view surface placed `inline`, and name it in the tool's `view`; see [Views under a result](/docs/developers/views/display#result). A view placed only `inline`, or also in a `modal`, keeps the app headless. `capabilities.skills` names folders of skills that the agents of the attached apps carry next to their own; see [Build a skill](/docs/developers/extensions/skills). The same attachment holds back the tools, their views and the skills.

## An agent of its own

A headless app may also declare an `agent`, with named agents beside it. It has no chat of its own, but another app's backend can start a conversation on it with [`ctx.sessions.create`](/docs/developers/apps/sessions#start-a-conversation-in-another-app), and the person sees that conversation when a notification or the starting app opens it.

## Lifecycle and consent

Disabling the headless app stops its offers at once: `tool_search` still lists its tools, marked "(not enabled)", and a call to one is refused in words the agent can pass on. An app that calls an offered tool gets the tool's answer only; it never gains the headless app's store, secrets or folders.

A call runs at the calling app's permission level: a tool that changes something or sends data out asks under Supervised. Keep tool inputs, outputs and effects explicit, including any network requests the app makes, and declare those hosts in `environment.network`.

An app with a surface in the rail or a tab may offer tools too. It stays an app, with one more capability: its offered tools reach every app, with no attachment to switch, and the person sees the offers on its settings page.
