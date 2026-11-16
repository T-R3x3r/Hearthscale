---
title: Use connectors and MCP servers
description: Connect a remote or packaged MCP server, choose which apps can use its tools, and give apps your accounts.
---

Connectors give apps tools from MCP servers: Hearthscale is an MCP client,
and the tools work with local models. Install one, then choose which
apps can use it. Installation alone does not attach it to an app.

## Install a connector {#install}

Choose **Install** on its [Marketplace listing](/docs/marketplace), or open
**Settings → Connectors → Install a connector**:

- **A server address**: enter a name and the publisher's HTTP or HTTPS address.
- **A folder on this device**: select the folder containing `app.json`.
  The folder is copied, and network access is limited to declared addresses.

Choose **Install**. Local connectors cannot start programs or run commands
entered in a form.

If a connector that runs on this device, such as one installed from a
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

Only connectors on this device or the local network may use local sign-in
addresses. Other connectors use HTTPS without reaching your local network.

**Sign out** deletes the token and requests revocation where supported.
Settings reports unconfirmed revocation. Without a window, use
`hearthscale connector login <id>` and follow the terminal prompts.

## Accounts {#accounts}

Some apps use an account of yours, such as a mail server, iCloud or
Fastmail. Hearthscale keeps the account, and you choose which apps may use
it. An app you give an account reaches that account's servers with the
password you entered or with a separate sign-in. An app asks for an account on
a card, at every permission level, after you click in the app:

- Choose **Use** and an account you already added, or **Add another
  account**.
- For a new account, fill in its form, such as your email address, your
  password and the servers, and choose **Add**. Passwords stay in the system
  keychain.
- An account that signs in through a browser opens its sign-in page. The
  app gets separate access there, for what it asks and nothing more.

Under **Accounts**, each account has a switch for each app that uses its
kind. Move the pointer onto the question mark to see its kind and its
servers. Switch an app off to take the account away from it. If an app's
sign-in ended, its row shows **Sign in again**. **Remove** takes the
account from every app, ends its sign-ins and deletes its passwords from the
keychain, after you confirm.

Removing an app detaches the accounts it uses, and the accounts stay under
**Accounts** until you remove them. When the app or another one asks for an
account of the same kind, its card offers them. An app's sign-in for an
account stays with what the app
[left behind](/docs/app/settings/permissions#left-behind) until you delete
that.

## Connectors and headless apps {#headless}

[Headless apps](/docs/app/use/apps#headless) attach to every app with an agent
when enabled. Connectors attach only where you choose. Both can be switched
off for individual apps.

## Disconnect or remove a connector {#disconnect-or-remove}

- **Disconnect** stops it; **Connect** starts it.
- **Reconnect** retries a failed connection.
- **Remove** signs out and deletes configuration, the copied folder and secrets
  after confirmation.
- A new version in the Marketplace installs automatically, as an app's does;
  **Update** installs it at once. A version that asks for more than the
  installed one, such as another network address, waits until you choose
  **Update**. After an update, new or changed tools need acceptance as in
  [Review a connector's tools](#tools).

To remove access from one app, switch that app off in connector settings.
See [Build a connector](/docs/developers/extensions/connectors) to make your own.
