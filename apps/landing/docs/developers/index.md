---
title: Build for Hearthscale
description: Choose what to build for Hearthscale, and learn how an app runs.
---

Hearthscale runs apps the way ChatGPT does. Your app brings its screens, its tools and, if you want one, an assistant. Hearthscale provides a place in the window, a bridge to the platform, and access to the user's models. An app built with OpenAI's Apps SDK runs here too, after [one command](/docs/developers/start/port).

:::figure{caption="Your own app: a view opened from the rail, the chat Hearthscale draws in it, and the app's tool call in the conversation."}
![The Hello app in a tile: its bar with 1 conversation and New conversation, the chat Hearthscale draws under it, the Greet call opened with its result Hello, Morgan!, and the reply.](/docs/images/dev-first-app.jpg)
:::

## Choose what to build

Apps, headless apps and connectors are folders with an `app.json` manifest. Themes use `manifest.json` instead. Choose a package type based on what you want to build:

| Kind         | What it holds                                                  | Build it for                                                            |
| ------------ | -------------------------------------------------------------- | ----------------------------------------------------------------------- |
| App          | Surfaces: views or web pages                                   | Screens in the rail or in tabs, with or without an assistant.           |
| Headless app | Tools, skills or an agent, and no surface in the rail or a tab | Tools and skills for the apps that have an agent, with no screen.       |
| Connector    | One MCP server and nothing else                                | A tool server that other MCP clients can use too. The user attaches it. |
| Theme        | A `manifest.json` and stylesheets, instead of an `app.json`    | A different look for the whole window.                                  |

A skill is a folder with a `SKILL.md`. An app or a headless app carries skills for its agent, and the user can keep skills for every app ([Build a skill](/docs/developers/extensions/skills)). Themes have their own guide: [Make a theme](/docs/developers/themes).

::::cards
:::card{title="Set up your environment" href="/docs/developers/start/setup" icon="terminal-line"}
The installed Hearthscale, its daemon for app links, and the `hearthscale` command.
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

Hearthscale reads the manifest first and shows the user what the app asks for. None of the app's code runs before the user enables the app.

An app's screens are **views**. A view runs in a sandboxed frame and uses the [MCP Apps](https://modelcontextprotocol.io/) standard. It reaches the platform through a bridge that supports OpenAI's `openai/*` keys and Hearthscale's `hearthscale/*` extensions. To call an extension that reaches the platform daemon, your app must declare it in `uses`.

Use the [UI kit](/docs/developers/views/kit) to make your views follow the user's theme. If a view needs a conversation, it reserves a rectangle for the chat. Hearthscale draws the transcript, the composer and the approval cards there. A view never reads what the user types into that chat, and no app can draw over an approval card.

An app's **backend**, `backend.js`, runs the app's tools in an isolated JavaScript engine with no Node built-ins. It reaches the user's folders, the network and Hearthscale only through the `ctx` object it receives. An app can also bring **MCP servers**, bundled in the package or remote. Their tools and `ui://` views become the app's tools and views.

Apps run on the user's models. An app says what kind of model it needs, Hearthscale picks one that fits, and the user can change it.

## Before you start

These guides use the installed Hearthscale and the `hearthscale` command that comes with it. Use that command to link, package and publish your work. The types and the UI kit your code imports come from npm, as `@hearthscale/app` and `@hearthscale/app-ui`. Start with [Set up your environment](/docs/developers/start/setup).

:::callout{type="idea" title="For coding agents"}
Every page is also available as Markdown. Add `.md` to its address, for example `/docs/developers/start/first-app.md`.
:::
