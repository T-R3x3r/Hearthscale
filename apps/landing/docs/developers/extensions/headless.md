---
title: Build a headless app
description: Offer tools and skills to the apps that have an agent, with no rail button and no tab.
---

A headless app has no surface in the rail or a tab, so it has no rail button and no tab of its own. It can still draw views under its tool results. Declare its shared tools and skills in `capabilities`. Agents in attached apps can then find and use them. The calling app supplies the conversation and the model.

Use one for a reusable feature such as a document converter, a local index or a service integration. It uses the same folder, backend and manifest as any app.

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

It declares no `surfaces`, so it is headless. It declares no `agent`, because the agents that call it belong to other apps. Other apps see the offered tool as `greeting-tools_greet`.

## Link the headless app {#link-it}

Run `hearthscale dev .` in the folder and approve the development link. The app is enabled immediately. To find it, open **Settings → Apps**. Its page shows the kind **Headless app**, its shared tools and skills, and the apps it's attached to.

:::figure{caption="A headless app's settings page: its kind, what it offers, and the apps it is attached to."}
![The settings page of Greeting tools: State Enabled, Kind Headless app, linked from a development folder, agreed to offer its tool Greet to other apps, and Attached to Caller with its switch on.](/docs/images/dev-headless.jpg)
:::

## Call the tool from another app {#call-it-from-an-app}

An enabled headless app is attached to every app with an agent. An app with an agent that is enabled later is attached to every enabled headless app. The user can switch an attachment off on either app's settings page: under **Headless apps** on the app's page, or under **Attached to** on the headless app's page.

To use the headless app's tools, an attached app's agent must declare `tool_search` and `tool_call`. A call from an app that isn't attached returns an error explaining why it was refused. The agent can pass this explanation to the user.

In a conversation of an app whose agent names both tools, ask:

> Use tool_search to find a tool that composes a greeting, then call it through tool_call to greet Morgan.

The agent searches the tools that apps share, gets the tool's definition, and calls `greeting-tools_greet`. The transcript shows the call under the agent's own tools. The headless app's backend runs the tool in its own environment.

## Show views and offer skills {#views-and-skills}

You can display a tool's result in a view below the call in the calling app's conversation. Declare a view surface with the `inline` placement and name it in the tool's `view`: see [Views under a result](/docs/developers/views/display#result). A view placed only `inline`, or also in a `modal`, keeps the app headless.

`capabilities.skills` names folders of skills. Agents in attached apps receive these skills alongside their own: see [Build a skill](/docs/developers/extensions/skills).

The same attachment controls the tools, their views and the skills.

## Give a headless app an agent {#an-agent-of-its-own}

A headless app can also declare an `agent` and additional named agents. Although it has no chat surface of its own, another app's backend can start a conversation with its agent using [`ctx.sessions.create`](/docs/developers/apps/sessions#start-a-conversation-in-another-app). The user sees that conversation when a notification or the starting app opens it.

## Permissions and disabling {#lifecycle-and-consent}

Disabling a headless app immediately makes its shared tools and skills unavailable. `tool_search` still lists its tools, marked "(not enabled)". A call to one is refused with an error the agent can pass on, such as `refused: Greeting tools is installed and not enabled`.

An app that calls an offered tool gets only the tool's result. It never gets the headless app's store, secrets or folders.

A call runs at the calling app's permission level. Under **Supervised**, a tool that changes something or sends data out asks first. Keep tool inputs, outputs and effects explicit, including any network requests the app makes, and declare those hosts in `environment.network`.

## Offer tools from an app with a screen

An app with a surface in the rail or a tab can offer tools too. Its shared tools are available to every app, with no attachment switch. Users can see those tools on the app's settings page.
