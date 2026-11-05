---
title: Build a headless app
description: Offer tools and skills to the apps that have an agent, or work in the background, with no rail button and no tab.
---

A headless app has no rail button or tab. It can share tools and skills with the apps that have an agent, and show views under tool results. Declare shared features in `capabilities`; attached apps supply the conversation and model. It can also [work on its own in the background](#background).

## Turn the greeting example into a headless app

Keep `backend.js` from the [first app](/docs/developers/start/first-app) in a folder named `greeting-tools`, with this manifest:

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

No `surfaces` makes it headless. It needs no `agent` because other apps' agents call `greeting-tools_greet`.

## Link the headless app {#link-it}

Run `hearthscale dev .` and approve the link. Find the enabled app in **Settings → Apps**.

:::figure{caption="A headless app's settings page: its kind, what it offers, and the apps it is attached to."}
![The settings page of Greeting tools: State Enabled, Kind Headless app, linked from a development folder, agreed to offer its tool Greet to other apps, and Attached to Caller with its switch on.](/docs/images/dev-headless.jpg)
:::

## Call the tool from another app {#call-it-from-an-app}

Enabled headless apps attach to every app with an agent, including apps enabled later. Users can switch attachments off under **Headless apps** on the calling app's settings or **Attached to** on the headless app's settings.

The calling agent needs `tool_search` and `tool_call`. Try:

> Find the greeting tool with tool_search, then use tool_call to greet Morgan.

The headless app's backend executes the tool in its own environment. Its call and result appear in the caller's conversation. Unattached calls fail with an explanation.

## Show views and offer skills {#views-and-skills}

Declare an `inline` view and name it in the tool's `view` to show [a result view](/docs/developers/views/display#result). Inline and modal views keep the app headless.

Use `capabilities.skills` to [share skills](/docs/developers/extensions/skills) with attached agents. The same attachment controls tools, views and skills.

## Give a headless app an agent {#an-agent-of-its-own}

A headless app can declare an agent and named agents. Another app starts their conversations with [`ctx.sessions.create`](/docs/developers/apps/sessions#start-a-conversation-in-another-app). A notification or the starting app can open them for the user.

## Work in the background {#background}

An app that needs no screen of its own can start from a [trigger](/docs/developers/apps/triggers) and keep its choices on its page in **Settings → Apps**. That page already holds its [models](/docs/developers/apps/models), its hotkey's keys and its [settings](/docs/developers/apps/settings), and a `tool` item there adds a button.

```json title="app.json"
{
  "environment": { "kind": "process", "lifetime": "service" },
  "uses": ["capture.microphone", "desktop.actions", "desktop.overlay", "models"],
  "models": { "transcription": { "required": true } },
  "triggers": [{ "name": "dictate", "kind": "hotkey", "hold": true }],
  "surfaces": [
    { "id": "hud", "kind": "view", "title": "Listening", "entry": "views/hud.js", "placements": ["overlay"] },
    { "id": "history", "kind": "view", "title": "History", "entry": "views/history.js", "placements": ["popover"] }
  ]
}
```

A [view over other programs](/docs/developers/views/display#overlay) and a [view at the tray icon](/docs/developers/views/display#popover) keep the app headless too. With nothing to open, its [introduction](/docs/developers/apps/manifest#onboarding) shows as soon as the user enables it, so a card there can offer the model it needs.

## Permissions and disabling {#lifecycle-and-consent}

Disabling the app immediately blocks its shared tools and skills. `tool_search` still lists its tools as "(not enabled)"; calls fail with a reason.

Callers receive tool results, without access to the headless app's store, secrets or folders. Calls use the caller's [permission level](/docs/developers/apps/permissions#levels). Declare tool effects and network hosts accurately.

## Offer tools from an app with a screen

Apps with rail or tab surfaces can also share tools. These are available to every app without attachment switches and listed on the provider app's settings page.
