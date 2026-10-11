---
title: Use connectors
description: Connect an MCP server and choose which apps can use its tools.
---

A **connector** is an MCP server whose tools your apps can use. MCP (Model Context Protocol) is a standard way for a program to offer tools to AI agents. Install a connector once, then choose which apps may use it. Installing it does not attach it to any app.

## Install a connector {#install}

To install a connector from the [Marketplace](/docs/marketplace), choose **Install** on its listing. For any other server, open **Settings → Connectors** and go to **Install a connector**, below the list. Under **Connect to**, choose one of these:

- **A server address**. Enter a **Name** you will recognise, and the **Address** the publisher gives you, which starts with `https://` or `http://`. If the server needs a sign-in, its page shows **Sign in** after you install it.
- **A folder on this computer**. Under **Folder**, choose **Choose folder** and pick the folder that holds the connector's `app.json`. Hearthscale copies the folder into its connectors folder. It runs the connector's server in a separate environment, which reaches only the addresses that `app.json` declares. The connector's page shows this under **Runs** and **Can reach**. If the connector's instructions name a secret, enter its **Secret name** and **Secret value**. Hearthscale keeps the value in the operating system's keychain, never in a file.

Then choose **Install**. A connector cannot start other programs, and Hearthscale never runs a command line from a form.

## Attach a connector to an app {#attach}

Open the connector in **Settings → Connectors**. The **Apps** section has a switch for each installed app. Switch on the apps that may use the connector. The list of connectors shows which apps use each one, and marks connectors that aren't attached to any app.

You can also do this on an app's settings page: **Attach a connector** under **Connectors**, and **Detach** on an attached one. Switch off an attached connector to disable its tools for that app without detaching it. The composer's **Attach** menu (**+**) has the same switch, under **Connectors**.

## Review a connector's tools {#tools}

A connector's page lists its tools and the apps that use it. Each tool has a switch.

The server can add a tool after the connection is made, or change a tool's description or schema. Each app handles the change according to its permission level:

- **Full access** accepts it immediately.
- **Auto** sends it for review.
- **Supervised** waits for you.

Choose **Review new tools** on the connector's page. Each app at **Supervised** then shows a card, **New tools from** and the connector's name, with **Accept these tools** and **Not now**. Until an app accepts the change, its agent cannot use those tools.

In a conversation, an app's agent finds a connector's tools by searching for them. At **Supervised**, a tool that changes something or reaches the network asks you before it runs. The other levels don't ask for approval ([Permission levels](/docs/app/settings/permissions#level)).

## Sign in to a connector {#sign-in}

A connector at a server address that needs a sign-in shows **Sign in** on its page. A card asks first: **Sign in to** and the connector's name, with **Sign in** and **Not now**. **Sign in** opens your browser at the service. After you sign in, the browser returns to Hearthscale on this computer, and Hearthscale keeps the token in the keychain.

A connector on this computer or your local network can also use sign-in addresses there. For a connector anywhere else, the sign-in never reaches this computer or your local network, and it uses HTTPS only.

Some servers give you a code instead. The card shows the code and the address where you enter it, for as long as the server keeps the code valid. The card closes by itself after you sign in there. **Not now** on that card stops the sign-in.

**Sign out** asks the server to end the access, if its sign-in service offers that, and deletes the token in any case. If the server does not confirm, the connector's page tells you.

On a computer with no window, run `hearthscale connector login <id>` to sign in from a terminal. The terminal asks you instead of the card. If a Hearthscale window is open, you can also answer there first.

## Connectors and headless apps {#headless}

A [headless app](/docs/app/use/apps#headless) also gives tools to your other apps, and it has no button on the rail. Unlike a connector, a headless app is attached to every app with an agent as soon as you enable it. To detach it from one app, use that app's settings page.

## Disconnect or remove a connector {#disconnect-or-remove}

**Disconnect** stops a connector, and **Connect** starts it again. **Reconnect** tries again after a connection failed or became unavailable. **Remove** asks you to confirm, then signs the connector out and deletes its configuration, folder and secrets. Sign-out follows the same process as **Sign out**. To take a connector away from one app, switch that app off on the connector's page.

When the Marketplace changes a connector you installed from it, the connector's page shows "The Marketplace changed this connector" and **Re-install**.

To build a connector, see the [developer documentation](/docs/developers/extensions/connectors).
