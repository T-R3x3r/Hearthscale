---
title: Connectors
description: What a connector is, how one is installed and signed in to, how it is attached to an app, what its tools may do, and what a plugin is.
section: Extending
order: 80
---

A connector is an outside service Hearthscale can call: a Model Context
Protocol server, either a program that runs on this computer or a server on
the network. It is installed once and authorised for each app separately, so
having GitHub installed does not mean every app can reach GitHub.

**Settings → Connectors** lists what you have, in two groups: **Installed by
you**, and **Published by an app**.

## Installing one {#install}

There are two ways in.

From the [Marketplace](/docs/marketplace/), an entry of the connector kind
carries the address and, where the server needs one, the scope it will ask
for. Install writes the connector; nothing is downloaded, because a connector
is a configuration and not an artefact.

From the **Install a connector** card on the Connectors page, by hand: an id,
then either a command to run or a URL to call, and, for a command, one
optional secret. A secret typed there goes to your operating system's
keychain, never to a file. The card takes a command or a URL and nothing else:
a scope, and any header a server wants, come from a registry entry only.

Pressing Install is the consent, so the connector is switched on at once — and
unauthorised. Where it needs signing in, its state reads **needs auth** until
you do.

## Signing in {#auth}

Open the connector and press **Sign in**. Hearthscale chooses the way in from
what the server itself advertises, in this order:

1. Where the server offers a device grant, you get a code to type into a page.
2. Otherwise a loopback redirect with PKCE, in the browser you normally use.
3. Where the server offers neither, it is refused before any browser opens,
   with the reason named.

That third case is not hypothetical. **A server that accepts only a client
secret cannot be added.** Slack's is one: it needs a Hearthscale-hosted token
exchange that does not exist yet, so adding `https://mcp.slack.com/mcp` by URL
is refused with the reason rather than half-working.

A connector never carries a static credential of ours. An `Authorization`
header written into a connector's configuration is refused, so signing in is
the only way a credential gets there.

## Attaching one to an app {#attach}

Installing is not attaching. An app reaches a connector only when it is
attached to that app, on the app's own settings page: **Attach a connector**
adds one, **Detach** takes it away, and a switch beside each one turns it off
without detaching it.

An app may recommend connectors. Enabling the app attaches every recommended
connector that is already installed, and the [enable
card](/docs/apps/#enable) says so, one line each. Detaching one afterwards
stays detached; the next enable does not undo your choice. A recommended
connector you have not installed draws a row with **Open in the Marketplace**.

Attaching is still not permission to call. The first time an app actually
calls one of a connector's tools, Hearthscale asks, once for that app and that
connector. The permission is listed under **Connectors** on the
[Permissions](/docs/permissions/#access) page and can be revoked there;
detaching revokes it in the same act, and removing a connector revokes it for
every app it was attached to.

## What a connector's tools may do {#tools}

Every tool a connector serves is treated as outbound, because it leaves the
process. A tool the server marks as read-only raises a quieter card; it never
removes one.

A connector's tools reach an agent only when you have pinned them, and the
connector's own page is where that is done — one switch per tool, with what it
costs in the prompt and what it says it does. Switching a tool off deletes its
pin and stops it being offered again as new. Switching it on pins it at the
description the server is serving now, so you are agreeing to what it does
today rather than what it did when you first saw it.

When a connector changes what it serves, the page says so — "N new tools" —
and nothing new reaches an agent until you have looked.

The page also shows what the connector is: its transport, its URL or the
command it runs, how many tools are accepted and roughly what they cost in a
prompt, and which apps have it attached. **Manage** at the foot holds
**Connect**, **Reconnect**, **Sign in**, **Log out**, **Disconnect** and
**Remove**.

Where the connector came from a catalogue entry that has since changed, the
page says so — "the registry entry for github changed; re-install to take it"
— and re-installing is how you take it. Nothing you have installed is ever
rewritten behind your back. Where the new entry asks for a different scope,
the old token is dropped and the connector asks you to sign in again.

## Plugins {#plugins}

A **plugin** is an app that publishes a connector and has no agent and no main
view of its own. It is a way of packaging tools rather than a place to talk,
so it never appears in the sidebar and it lives in the **Plugins** group in
settings. Everything else about it is an app: it has a folder, a manifest, an
enable card and a page.

The browser is a plugin. So is the schedules plugin, which is how a schedule
is written. Connectors published this way appear under **Published by an app**
on the Connectors page, named as "published by the _Browser_ plugin", and they
are attached, switched and revoked exactly like a connector you installed
yourself.
