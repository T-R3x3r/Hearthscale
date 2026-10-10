---
title: Connectors
description: Give an app access to the tools of an MCP server.
---

A **connector** is an MCP server whose tools apps can use. Install a connector once, then choose which apps may use it: installing it does not attach it to any app.

## Install a connector {#install}

The Marketplace lists connectors; **Install** on a listing is all a listed one needs. For any other server, open **Settings → Connectors** and use **Install a connector** at the foot of the list. Under **Connect to**, choose:

1. **A server address**: under **Name**, a name you will recognise, and under **Address**, the address the publisher gives you, `https://` or `http://`. A server that needs a sign-in shows **Sign in** on its page once it is installed.
2. **A folder on this computer**: under **Folder**, choose **Choose folder** and pick a folder that holds the connector's `app.json`. Hearthscale copies the folder into its own connectors folder and runs the connector's server in an environment of its own, which reaches only the addresses the `app.json` declares. The connector's page says what it runs and what it can reach. When the connector's instructions name a secret, enter its **Secret name** and **Secret value**; the value goes to the operating system's keychain, never to a file.

A connector cannot start other programs, and Hearthscale never runs a command line from a form.

## Attach it to an app {#attach}

Open the connector in **Settings → Connectors**. The **Apps** section has one switch per installed app; switch on the apps that may use it. The list shows which apps use each connector and marks the ones no app has attached.

An app's settings page does the same from the other side: **Attach a connector** under **Connectors**, and **Detach** on an attached one. The switch beside an attached connector holds its tools back from that app while it stays attached; the composer's **Attach** menu (**+**) shows the same switch under **Connectors**.

## Review the tools {#tools}

A connector's page lists its tools, and which apps use it. Each tool has a switch. A tool the server adds after the connection is made, or one whose description or schema changes, reaches each app at that app's permission level: **Full access** takes it at once, **Auto** sends it to the review, and **Supervised** waits for you. Choose **Review new tools** on the connector's page: each app at **Supervised** then raises a card, "New tools from" and the connector's name, with **Accept these tools** and **Not now**. Until an app takes the change, its agent cannot use those tools.

An app's agent finds a connector's tools by searching for them in a conversation. At **Supervised**, a tool that changes something or reaches the network asks you before it runs; at the other levels nothing asks ([Permission levels](/docs/app/settings/permissions#level)).

## Sign in {#sign-in}

A connector at a server address that needs a sign-in shows **Sign in** on its page. A card asks first, "Sign in to" and the connector's name, with **Sign in** and **Not now**; **Sign in** opens your browser at the service. The sign-in comes back to Hearthscale on this computer, and the token stays in the keychain. A connector on this computer or your local network signs in there as well; the sign-in of a connector anywhere else never reaches this computer or your local network, and it goes over https only. Some servers give a code instead: the card shows it and the address to enter it at, for as long as the server keeps the code valid, and closes on its own once you have signed in there. **Not now** on that card stops the sign-in. **Sign out** asks the server to end the access, when its sign-in service offers that, and forgets the token either way; if the server does not confirm it, the page says so. On a computer with no window, `hearthscale connector login <id>` does the same from a terminal: it asks you there, where the card would, and a window that is open can answer first.

## Connectors and headless apps {#headless}

A [headless app](/docs/app/use/apps#headless) also offers tools to your other apps, and it has no button on the rail. Unlike a connector, a headless app is attached to every app with an agent as soon as you enable it; you detach it from one app on that app's settings page.

## Disconnect or remove

**Disconnect** stops a connector, and **Connect** starts it again. **Reconnect** retries a connection that failed or is unavailable. **Remove** asks first, then signs it out as **Sign out** does and deletes its configuration, its folder and its secrets. To take access away from one app, switch the app off on the connector's page.

When the Marketplace changes a connector you installed from it, its page says "The Marketplace changed this connector" and offers **Re-install**.

Building a connector? Start with the [developer documentation](/docs/developers/extensions/connectors).
