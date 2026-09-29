---
title: Connectors
description: Give an app access to the tools of an MCP server.
---

A **connector** is an MCP server whose tools apps can use. Install a connector once, then choose which apps may use it: installing it does not attach it to any app.

## Install a connector {#install}

The Marketplace lists connectors; **Install** on a listing is all a listed one needs. For any other server, open **Settings → Connectors** and use **Install a connector** at the foot of the list. Under **Connect to**, choose:

1. **A server address**: the address the publisher gives you, `https://` or `http://`, and a name you will recognise. A server that needs a sign-in shows **Sign in** on its page once it is installed.
2. **A folder on this computer**: a folder holding a `connector.json` and the JavaScript entry it names. Hearthscale copies the folder into its own connectors folder and runs the entry on its own Node, in an environment that reaches only the endpoints the `connector.json` declares. When the connector's instructions name a secret, enter its **Secret name** and **Secret value**; the value goes to the operating system's keychain, never to a file.

A connector cannot start other programs, and Hearthscale never runs a command line from a form.

## Attach it to an app {#attach}

Open the connector in **Settings → Connectors**. The **Apps** section has one switch per installed app; switch on the apps that may use it. The list shows which apps use each connector and marks the ones no app has attached.

An app's settings page does the same from the other side: **Attach a connector** under **Connectors**, and **Detach** on an attached one. The switch beside an attached connector holds its tools back from that app while it stays attached; the composer's **+** menu shows the same switch.

## Review the tools {#tools}

A connector's page lists its tools, and which apps use it. Each tool has a switch. A tool the server adds after the connection is made, or one whose description or schema changes, reaches each app at that app's permission level: **Full access** takes it at once, **Auto** sends it to the review, and **Supervised** waits for you, where **Review new tools** shows the additions on one card. Until an app takes the change, its agent cannot use those tools.

An app finds a connector's tools by searching for them in a conversation, and an agent describes a tool before it calls it. At **Supervised**, a tool that changes something or reaches the network asks you before it runs; at the other levels nothing asks ([Permission levels](/docs/app/settings/permissions#level)).

## Sign in {#sign-in}

A connector at a server address that needs a sign-in shows **Sign in** on its page. The page opens your browser; the sign-in comes back to Hearthscale on this computer, and the token stays in the keychain. A connector on this computer or your local network signs in there as well; the sign-in of a connector anywhere else never reaches this computer or your local network, and it goes over https only. Some servers give a code instead: the card shows it and the address to enter it at, for as long as the server keeps the code valid, and closes on its own once you have signed in there. **Not now** on that card stops the sign-in. **Log out** asks the server to end the access, when its sign-in service offers that, and forgets the token either way; if the server does not confirm it, the page says so. On a computer with no window, `hearthscale connector login <id>` does the same from a terminal: it asks you there, where the card would, and a window that is open can answer first.

## Plugins {#plugins}

A plugin is an app from the Marketplace that offers tools, views, panels or skills to other apps and draws no window of its own. Unlike a connector, a plugin is attached to every app with an assistant as soon as you enable it; you detach it from one app on that app's settings page. A plugin shows under **Plugins** in Settings with what it offers, and switching it off takes its offers away from every app at once. See [Plugins](/docs/app/use/apps#plugins).

## Disconnect or remove

**Disconnect** stops a connector, and **Connect** starts it again. **Reconnect** retries a connection that failed or is unavailable. **Remove** signs it out as **Log out** does, then deletes its configuration, its folder and its secrets. To take access away from one app, switch the app off on the connector's page.

Building a connector? Start with the [developer documentation](/docs/developers/extensions/connectors).
