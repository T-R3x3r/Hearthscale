---
title: Build for Hearthscale
description: Create apps, plugins, connectors, skills and themes.
---

Extend Hearthscale with an assistant of your own, tools other apps can call, a connector to a service, or instructions that make a workflow repeatable.

:::figure{caption="An app of your own: its tool in a conversation Hearthscale draws for it."}
![The Hello app: a conversation in which the Greet tool answered Hello, Morgan!](/docs/images/dev-first-app.jpg)
:::

## Choose what to build

| Extension     | Choose it when you need                                                                    |
| ------------- | ------------------------------------------------------------------------------------------ |
| App           | Your own assistant, conversations, a main view or panels.                                  |
| Plugin        | Tools, views, skills or panels for the apps it is attached to, with no window of its own.  |
| MCP connector | A tool server other MCP clients can use too, installed and attached to apps by the person. |
| Skill         | Reusable instructions and supporting files.                                                |
| Theme         | A different appearance using CSS and local assets.                                         |

Apps and plugins are the same kind of package: a folder with `app.json` and code. A plugin is a package with no `contributes.main`; what it offers under `capabilities` is what the agents of the apps it is attached to find and call, and its panels show in those apps' windows.

::::cards
:::card{title="Set up your environment" href="/docs/developers/start/setup" icon="terminal-line"}
The development desktop and the `hearthscale` command.
:::
:::card{title="Build your first app" href="/docs/developers/start/first-app" icon="apps-2-line"}
A complete app with one tool, in two files.
:::
:::card{title="Offer tools to other apps" href="/docs/developers/apps/capabilities" icon="link"}
The capability bus: what apps offer each other.
:::
:::card{title="Publish to the Marketplace" href="/docs/developers/publish" icon="download-2-line"}
Release it from GitHub and list it.
:::
::::

## How an app runs

Hearthscale reads the manifest first and shows the person what the app asks for. The app's code runs only after the app is enabled.

The backend, `backend.js`, runs in an environment of its own that Hearthscale starts when the app is first needed, with the folders, hosts and namespaces the manifest declares and nothing else. It exports the bodies of the tools the manifest declares. Hearthscale draws the whole conversation for an app with an agent: the transcript, the composer, the model picker and the approval cards.

A page of its own, `ui.js`, runs in the app's realm: a guest page inside the Hearthscale window, loading the app's page with a bridge as its only way out. Credentials and the platform's tokens never reach it. The page can mount the standard chat inside its own layout.

Every app runs on the models the person has. An app states what kind of model it needs; Hearthscale picks one that fits, and the person can change it.

## Before you start

These guides work from a Hearthscale source checkout. It holds the packages your code imports and the `hearthscale` command that links, packs and publishes your work. Start with [Set up your environment](/docs/developers/start/setup).

:::callout{type="idea" title="For coding agents"}
Every page is also available as Markdown: add `.md` to its address, for example `/docs/developers/start/first-app.md`.
:::
