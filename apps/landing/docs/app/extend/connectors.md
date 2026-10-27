---
title: Use connectors
description: Connect an MCP server and choose which apps can use its tools.
---

Connectors give apps tools from MCP servers. Install one, then choose which
apps can use it. Installation alone does not attach it to an app.

## Install a connector {#install}

Choose **Install** on its [Marketplace listing](/docs/marketplace), or open
**Settings → Connectors → Install a connector**:

- **A server address**: enter a name and the publisher's HTTP or HTTPS address.
- **A folder on this computer**: select the folder containing `app.json`.
  Hearthscale copies it and limits its network access to declared addresses.

Choose **Install**. Local connectors cannot start programs or run commands
entered in a form.

If a connector that runs on this computer, such as one installed from a
folder, needs secrets, such as an API key, enter them under **Secrets** on the
connector's settings page and choose **Save secrets**. The values stay in the
system keychain. A connector at a server address has no **Secrets** section.

## Attach a connector to an app {#attach}

Open the connector's settings and switch on apps under **Apps**. You can also
use **Attach a connector** or **Detach** in an app's settings.

An attached connector's switch in app settings or the composer's **+** menu
disables its tools for that app without detaching it.

For an app with an agent, each attached connector that is switched on has an
**Always load** switch with the connector's name, such as **Always load
Gmail**. It puts the connector's tools in every request of the app's agent,
so the model calls them without searching for them first. Each loaded tool
takes room in the model's context.

## Review a connector's tools {#tools}

Connector settings list tools with individual switches. Added tools or changed
descriptions and schemas need acceptance for each app: Full access accepts,
Auto reviews, and Supervised waits for you.

At Supervised, choose **Review new tools**, then **Accept these tools** on
each app's card. Until accepted, changed tools are unavailable. Tool calls
follow the app's [permission level](/docs/app/settings/permissions#level).

## Sign in to a connector {#sign-in}

Choose **Sign in** in its settings, then on the confirmation card. Complete
the browser flow, or enter the displayed device code at the named address.
**Not now** cancels. Tokens stay in the keychain.

Only connectors on this computer or the local network may use local sign-in
addresses. Other connectors use HTTPS without reaching your local network.

**Sign out** deletes the token and requests revocation where supported.
Settings reports unconfirmed revocation. Without a window, use
`hearthscale connector login <id>` and follow the terminal prompts.

## Connectors and headless apps {#headless}

[Headless apps](/docs/app/use/apps#headless) attach to every app with an agent
when enabled. Connectors attach only where you choose. Both can be switched
off for individual apps.

## Disconnect or remove a connector {#disconnect-or-remove}

- **Disconnect** stops it; **Connect** starts it.
- **Reconnect** retries a failed connection.
- **Remove** signs out and deletes configuration, the copied folder and secrets
  after confirmation.
- A new version in the Marketplace installs on its own, as an app's does;
  **Update** installs it at once. A version that asks for more than the
  installed one, such as another network address, waits until you choose
  **Update**. After an update, new or changed tools need acceptance as in
  [Review a connector's tools](#tools).

To remove access from one app, switch that app off in connector settings.
See [Build a connector](/docs/developers/extensions/connectors) to make your own.
