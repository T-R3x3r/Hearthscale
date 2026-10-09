---
title: Build for Hearthscale
description: Build apps, headless apps, connectors, skills and themes.
---

Hearthscale runs apps the way ChatGPT runs them: your app brings its own screens, its tools and, if you want one, an assistant, and Hearthscale gives it a place in the window, a bridge to the platform and the person's models. An app built with OpenAI's Apps SDK runs here too, after [one command](/docs/developers/start/port).

:::figure{caption="An app of your own: a view in the rail with the chat Hearthscale draws in it, and the app's tool in the conversation."}
![The Hello app in a tile: its bar with 1 conversation and New conversation, the chat Hearthscale draws under it, the Greet call opened with its result Hello, Morgan!, and the reply.](/docs/images/dev-first-app.jpg)
:::

## Choose what to build

Every package is a folder with an `app.json`. What the package holds decides its kind:

| Kind         | It holds                                                       | Choose it when you need                                                      |
| ------------ | -------------------------------------------------------------- | ---------------------------------------------------------------------------- |
| App          | Surfaces: views or web pages                                   | Screens of your own in the rail or in tabs, with or without an assistant.    |
| Headless app | Tools, skills or an agent, and no surface in the rail or a tab | Tools and skills for the apps that have an agent, with no screen of its own. |
| Connector    | One MCP server and nothing else                                | A tool server that other MCP clients can use too, which the person attaches. |
| Theme        | A `manifest.json` and style sheets, instead of an `app.json`   | A different look for the whole window.                                       |

A skill is a folder with a `SKILL.md`, which an app or a headless app carries for its agent, or which the person keeps for every app. A theme has a guide of its own: [Make a theme](/docs/developers/themes).

::::cards
:::card{title="Set up your environment" href="/docs/developers/start/setup" icon="terminal-line"}
The development desktop and the `hearthscale` command.
:::
:::card{title="Build your first app" href="/docs/developers/start/first-app" icon="apps-2-line"}
A view in the rail with a chat in it, an assistant and one tool.
:::
:::card{title="Port an OpenAI app" href="/docs/developers/start/port" icon="link"}
Run a ChatGPT app in Hearthscale with the files you already ship.
:::
:::card{title="Publish to the Marketplace" href="/docs/developers/publish" icon="download-2-line"}
Release it from GitHub and list it.
:::
::::

## How an app runs

Hearthscale reads the manifest first and shows the person what the app asks for. None of the app's code runs before the person enables it.

An app's screens are **views**: documents that run in sandboxed frames and speak the [MCP Apps](https://modelcontextprotocol.io/) standard. A view reaches the platform only through the bridge, where Hearthscale answers OpenAI's `openai/*` keys and its own `hearthscale/*` extensions, and each extension that reaches the platform answers only when the manifest's `uses` names it. The view draws with the [UI kit](/docs/developers/views/kit), so it wears the person's theme. Where a view needs a conversation, it leaves a rectangle for the chat, and Hearthscale draws the transcript, the composer and the approval cards there itself. A view never reads what the person types into that chat, and no app can draw over an approval card.

An app's **backend**, `backend.js`, runs its tools in an isolated JavaScript engine with no Node built-ins, reaching the person's folders, the network and the platform only through the `ctx` it receives. An app can also bring **MCP servers**, bundled in the package or remote, whose tools and `ui://` views become the app's own.

Every app runs on the models the person has. An app says what kind of model it needs; Hearthscale picks one that fits, and the person can change it.

## Before you start

These guides work from a Hearthscale source checkout, which runs the development desktop and builds the `hearthscale` command that links, packs and publishes your work. The types and the UI kit your code imports come from npm, as `@hearthscale/app` and `@hearthscale/app-ui`. Start with [Set up your environment](/docs/developers/start/setup).

:::callout{type="idea" title="For coding agents"}
Every page is also available as Markdown: add `.md` to its address, for example `/docs/developers/start/first-app.md`.
:::
