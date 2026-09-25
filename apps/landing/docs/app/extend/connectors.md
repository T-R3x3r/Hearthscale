---
title: Connectors
description: Give an app access to the tools of an MCP server.
---

A **connector** is an MCP server whose tools apps can use. Install a connector once, then choose which apps may use it: installing it does not attach it to any app.

## Install a connector {#add}

The Marketplace lists connectors; **Install** on a listing is all a listed one needs. For any other server, open **Settings → Connectors** and use the form at the foot of the list:

1. **Server address**: an `https://` address the publisher gives you, and an id you will recognise. A server that needs a sign-in shows **Sign in** on its page once it is installed.
2. **Folder on this computer**: a folder holding a `connector.json` and the JavaScript entry it names. Hearthscale copies the folder into its own connectors folder and runs the entry on its own Node, in an environment that reaches only the endpoints the `connector.json` declares. A folder that names secret environment variables takes their values in the form; they go to the operating system's keychain, never to a file.

A connector cannot start other programs, and Hearthscale never runs a command line from a form.

## Attach it to an app {#attach}

Open the connector in **Settings → Connectors**. The **Apps** section has one switch per installed app; switch on the apps that may use it. The list shows which apps use each connector and marks the ones no app has attached.

## Review the tools {#tools}

A connector's page lists its tools, and which apps use it. Each tool has a switch. A tool the server adds after the connection is made waits for you: **Review new tools** shows the additions on one card, and a tool stays out of every agent's reach until you accept it. A tool whose description or schema changes is presented again the same way.

An app finds a connector's tools by searching for them in a conversation; an agent describes a tool before it calls it, and the first call of a tool that changes something asks you, unless the app runs at a level that does not ask.

## Sign in {#sign-in}

An `https://` connector that needs a sign-in shows **Sign in** on its page. The page opens your browser; the sign-in comes back to Hearthscale on this computer, and the token stays in the keychain. **Log out** forgets it. On a computer with no window, `hearthscale connector login <id>` does the same from a terminal.

## Plugins {#plugins}

A plugin is an app from the Marketplace that offers tools, views or skills to other apps and draws no window of its own. Unlike a connector, it is not attached: an app's assistant finds what a plugin offers by searching for it, and the first call of a tool that changes something asks you, like any tool. A plugin shows under **Apps** in Settings with what it offers; switching it off takes its offers away from every app at once.

## Disconnect or remove

**Disconnect** stops a connector. **Reconnect** starts it again, or retries a failed connection. **Remove** deletes its configuration, its folder and its secrets. To take access away from one app, switch the app off on the connector's page, or revoke its grants in [Permissions](/docs/app/settings/permissions#access).

Building a connector? Start with the [developer documentation](/docs/developers/extensions/connectors).
