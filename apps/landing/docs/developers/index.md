---
title: Build for Hearthscale
description: Create apps, plugins, connectors and reusable skills.
---

Extend Hearthscale with a workspace of your own, tools for existing apps, or instructions that make a workflow repeatable.

## Choose what to build

| Extension     | Choose it when you need                                      |
| ------------- | ------------------------------------------------------------ |
| App           | Your own assistant, conversations, main view or panels.      |
| Plugin        | Tools that other Hearthscale apps can attach as a connector. |
| MCP connector | A tool server usable through the Model Context Protocol.     |
| Skill         | Reusable instructions and supporting files.                  |
| Theme         | A different appearance using CSS and local assets.           |

An app can also publish a connector. These choices describe how people use the extension, rather than separate languages or packaging systems.

::::cards
:::card{title="Build your first app" href="/docs/developers/first-app" icon="apps-2-line"}
A complete app with one tool and Hearthscale's conversation UI.
:::
:::card{title="Publish tools as a plugin" href="/docs/developers/extensions/plugins" icon="link"}
Make tools available to other apps.
:::
:::card{title="Build an MCP connector" href="/docs/developers/extensions/connectors" icon="terminal-line"}
Connect an independent tool server.
:::
:::card{title="Write a skill" href="/docs/developers/extensions/skills" icon="book-open-line"}
Package a workflow as instructions.
:::
::::

## The development environment

These guides describe the implemented **API 1** app contract and the development workflow in a Hearthscale source checkout. The SDK packages are workspace packages; these instructions do not assume a public npm release.

Use the checkout's package versions. Start with a running desktop app and an available model, then link your extension locally. When the extension is ready, follow [Publish to the Marketplace](/docs/developers/publish).

## How an app runs

The platform loads the app's manifest, asks for enablement and starts its backend in a separate process. The backend registers tools and composes an agent. Hearthscale can draw the conversation for you.

A custom interface runs in the app's own view and communicates with its backend through the provided client. Credentials and platform authority do not belong in that page.

The SDK currently routes model work through agent sessions. Direct model-operation APIs for arbitrary media or background inference are not available.
