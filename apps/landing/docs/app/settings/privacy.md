---
title: Privacy
description: What never leaves this computer, everything that does leave it and what starts each one, and why there is no telemetry of any kind.
---

This page is about what the software does. Every request Hearthscale makes is
listed below, with the act that starts it, so you can read the whole of it in
one place rather than inferring it from behaviour. A privacy policy is a legal
document and a separate thing; this is not that page.

The rule the rest of this follows: **nothing leaves this computer unless you
made it so.**

## What never leaves {#never}

- **Your conversations.** Every message, every reply, every tool call and its
  result, and the titles and summaries written for them. They are files in your
  data folder and nothing uploads them.
- **The files a tool read or wrote**, and the paths it resolved — with one
  exception, which is a turn you chose to run somewhere else, [below](/docs/app/settings/privacy#elsewhere).
- **Your permissions.** Grants, permission levels, the record of what was
  decided and how — all local, and there is no copy anywhere else to revoke.
- **Your keys.** The install's own token, the credentials you sign connectors
  in with, and the key of any cloud provider you add go to your operating
  system's keychain. They are never written to a file and never sent to us.
- **The logs.** One local file a day for the platform and one rotating file for
  the engine, described in
  [Troubleshooting](/docs/app/settings/troubleshooting#logs). Nothing ships them anywhere.

**There is no telemetry.** No analytics, no usage ping, no crash reporter, no
"help us improve" switch that is on by default and no version of one that is
off. Hearthscale does not count how many conversations you have, which apps you
enable or whether you opened it today, because it never asks.

**No online sign-in is required for local use.** On one computer the parts find
each other over the loopback interface, with no account and no network, and
they always will.

## What leaves, and when {#leaves}

Nine things. Each one names what starts it.

### Downloading a model {#models}

Model files are fetched from Hugging Face, which is where the curated set and
anything you find in the dashboard's Discover page live. A first run with an
empty library downloads the set this computer can carry; every other download
is one you pressed. Searching Discover queries Hugging Face on the keystroke
you made, and nothing polls it in the background.

### The marketplace catalogue {#catalogue}

The catalogue and the pictures beside its rows are fetched from a host that
keeps an access log Hearthscale does not control, and the periodic fetch runs
only while something from the catalogue is installed. A machine that installs
nothing from it is never checked in on.

Opening the [Marketplace](/docs/marketplace) fetches a fresh catalogue; after
that it is re-checked at start-up and every six hours. The request carries the
identifier of the copy you already have and nothing else: no account, no list
of what you installed, no machine identifier and no query string. Installing
something downloads that artefact from where its entry says it lives.

### The update check {#updates}

One HTTPS request for the release file, against the repository the releases are
published from. No identifier, no account, no body, and nothing about the
machine beyond what any HTTPS request carries. It runs fifteen seconds after
start and then every six hours; switching **Check for updates automatically**
off makes no update network call at all. See
[Updates](/docs/app/settings#updates).

### Linking an account {#account}

Optional, and it does one thing: it lists your computers so they can find each
other. Signing in happens in the browser you normally use. What the service
then holds is your account, one row per computer you linked with its name and
which kind it is, and — once you add a computer on the Providers page — the
address that computer can be reached at.

No conversation, no file, no key and no model list is ever sent there, and the
account grants nothing: an approval on the other computer is what lets two
machines talk. See [Account](/docs/app/start/account).

### The engine's own address {#endpoint}

So that a computer you approve can reach this one, the engine binds a network
endpoint when it starts. Binding it publishes this computer's endpoint key and
the addresses it answers on to a public discovery service, and a public relay
carries the traffic where two computers cannot reach each other directly.

What is published is an address, never a conversation, a file or a credential.
A computer that dials without being approved is refused at the handshake and
its attempt is recorded for you to answer; see [Server](/docs/server#approve).

### A turn that does not run on this computer {#elsewhere}

Where a turn runs on another computer of yours, on a cloud endpoint you added
or on a subscription provider, the model's host sees the conversation **and the
contents of every file the tools read**, because the loop sends them. That is
what running a model elsewhere means, and it is disclosed twice: the chip names
the provider before the first token, and the model is told in one sentence that
the turn is not on this computer.

Nothing arranges this by itself. A cloud endpoint exists because you added it,
another computer serves because you linked it and approved it, and the model
that folds a long conversation into a summary always resolves to one on this
device. See [Models](/docs/app/extend/models#elsewhere).

### The ChatGPT subscription bridge {#codex}

Where the Codex CLI is on your PATH and signed in, its account and plan are
read from your own machine and it appears as a provider. The credential stays
inside OpenAI's own program: Hearthscale never sees it, never writes it and
never reads it. Running a turn on that provider sends the turn to OpenAI, like
any other provider that is not this computer.

### Connectors {#connectors}

A [connector](/docs/app/extend/connectors) is an outside service, so every one of its
tools is treated as outbound and the first call an app makes to one asks you.
Signing in opens the server's own page in the browser you normally use, and the
token it returns goes to your keychain. What a connector's tools then send is
what the tool says it sends, on the entry page and on the card.

### What an app reaches {#apps}

An app declares which hosts it may reach, and a tool that sends data out is
marked as such and asks before it runs. Reading a website through your own
signed-in browser profile is its own permission, asked once per app, because
the permission is your profile rather than one site.

The [permission level](/docs/app/settings/permissions#level) decides how much of that is
silent, and never whether the record is kept: every call is written to the
conversation's own log with how it was decided, whether or not anyone was
asked.

## Answering the question the Permissions page raises {#answer}

[Permissions](/docs/app/settings/permissions) says what asks before it happens. This page
says where the bytes go. Together they are the whole of it: a conversation, the
files it touched and the keys it used stay on this machine, and every route off
it is in the list above, opened by an act of yours and revocable in the same
place you opened it.
