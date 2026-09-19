---
title: Connectors and plugins
description: Give an app access to tools from a plugin or an MCP server.
---

A **connector** is a set of tools an app can use. It may come from an MCP server or from a Hearthscale app. A **plugin** is a Hearthscale app that publishes a connector without its own main view or agent.

Install a connector once, then choose which apps can use it. Installing it does not attach it to every app.

## Add an MCP connector {#add}

Open **Settings → Connectors** and find the add form.

1. Give the connector an ID you can recognize.
2. Choose its transport: a local command using **stdio**, or an **HTTP** endpoint.
3. Enter the command or URL supplied by the connector's publisher.
4. If a local command needs a secret environment variable, enter its name and value in the secret fields.
5. Add the connector and inspect its status and discovered tools.

For local commands, arguments are separated by whitespace. The form is not a shell command editor: do not enter pipelines or rely on shell quoting for paths containing spaces.

An HTTP connector may show **Sign in** when authentication is required. Complete that flow in your browser. A service that requires unavailable client registration cannot be connected just by retrying.

:::figure{caption="Install an MCP connector here, then attach it to the apps that need it."}
![Connector settings showing the connected Schedules connector and the form for installing an MCP connector.](/docs/images/connectors.jpg)
:::

## Attach it to an app {#attach}

Open the app's settings page and its **Connectors** section. Attach the connector there. Review the permission request when the app first uses it.

In a conversation, **+ → Connectors** lets you switch attached connectors on or off for that conversation. **Manage connectors** opens the app's settings.

## Review the tools {#tools}

Open a connector in **Settings → Connectors** to see its tools, approximate prompt cost and the apps using it. Tool switches control which tools are accepted. **Review new tools** lets you inspect tools that appeared after the connection was established.

A connected server with no accepted tools will not give the agent useful actions. Check this page when an app cannot find a tool you expected.

:::figure{caption="Inspect a connector’s tools and see which apps use it."}
![The Schedules connector details with accepted tools, their descriptions and the app using them.](/docs/images/connector-tools.jpg)
:::

## Built-in plugins {#plugins}

The Browser plugin provides browsing tools. The Schedules app publishes tools for creating and managing scheduled tasks. They use the same per-app connector attachment model.

A plugin has its own enable switch in Settings. Disabling the publisher makes its connector unavailable.

## Disconnect or remove

**Disconnect** stops a connector. **Reconnect** retries a failed connection. **Remove** removes its configuration. To take access away from one app, remove that app's attachment or revoke its grant in [Permissions](/docs/app/settings/permissions#access).

Building a connector? Start with [developer documentation](/docs/developers/extensions/connectors).
