---
title: Build for Hearthscale
description: Create apps, plugins, connectors, skills and themes.
---

Extend Hearthscale with a workspace of your own, tools for existing apps, or instructions that make a workflow repeatable.

:::figure{caption="An app of your own: a tool in Hearthscale's conversation, and a panel the app draws itself."}
![The Hello app: a conversation greeting Ada and Grace beside a Greetings panel that lists both greetings.](/docs/images/dev-panel.jpg)
:::

## Choose what to build

| Extension     | Choose it when you need                                      |
| ------------- | ------------------------------------------------------------ |
| App           | Your own assistant, conversations, main view or panels.      |
| Plugin        | Tools that other Hearthscale apps can attach as a connector. |
| MCP connector | A tool server usable through the Model Context Protocol.     |
| Skill         | Reusable instructions and supporting files.                  |
| Theme         | A different appearance using CSS and local assets.           |

Apps and plugins are the same kind of package: a folder with `app.json` and code. A plugin publishes its tools as a connector and has no conversation or main view of its own. An app can publish a connector too.

::::cards
:::card{title="Set up your environment" href="/docs/developers/start/setup" icon="terminal-line"}
The development desktop and the `hearthscale` command.
:::
:::card{title="Build your first app" href="/docs/developers/start/first-app" icon="apps-2-line"}
A complete app with one tool, in two files.
:::
:::card{title="Publish tools as a plugin" href="/docs/developers/extensions/plugins" icon="link"}
Make tools available to other apps.
:::
:::card{title="Publish to the Marketplace" href="/docs/developers/publish" icon="download-2-line"}
Release it from GitHub and list it.
:::
::::

## How an app runs

Hearthscale reads the manifest first and shows the person what the app asks for. The app's code runs only after it is enabled.

The backend, `backend.js`, runs in a Node process of its own that Hearthscale starts when the app is first needed. It registers tools and composes the app's agent. Hearthscale can draw the whole conversation for you: the transcript, the composer, the model picker and the approval cards.

A custom interface, `ui.js`, runs in the app's own isolated view and talks to its backend through `AppClient`. Credentials and the platform's token never reach that page.

An app can also run models of its own outside a conversation, such as an embedding or image model, through [inference slots](/docs/developers/apps/models).

## Before you start

These guides work from a Hearthscale source checkout. It holds the SDK packages your code imports and the `hearthscale` command that links, packs and publishes your work; neither is released on npm. Start with [Set up your environment](/docs/developers/start/setup).

:::callout{type="idea" title="For coding agents"}
Every page is also available as Markdown: add `.md` to its address, for example `/docs/developers/start/first-app.md`.
:::
