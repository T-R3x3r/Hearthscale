---
title: Permissions
description: What asks before it happens, what runs without asking, the three permission levels, the sandbox on each platform, and everything an app currently holds.
---

Hearthscale runs an agent on your own computer, with your own account. What
keeps that safe is not a promise: it is three things you can see. The card
that asks before something happens. The level that says how much of that
asking you want. And the sandbox, which decides what a command is able to do
at all, whether or not anyone asked.

**Settings → Permissions** holds all three, plus a list of everything every
app currently holds.

## Cards {#cards}

A card is Hearthscale asking. It appears in the conversation, above the
composer, and nothing has happened yet when you see it.

Everything on a card is a fact the core worked out for itself — the resolved
absolute path, the resolved host, the connector, the tool, the app. Where an
app or a connector wrote prose of its own, it is shown as a quotation in a
block of its own, because the card states what will happen, not what someone
says will happen.

A card raised by something the model proposed carries two answers, **Allow**
and **Not now**, and Enter and Escape answer them. Some carry a third on the
left which grants something durable instead of answering once — **Always allow
in this folder** on a file write. What that mints appears in [Access](/docs/app/settings/permissions#access)
below, in the words you were shown.

Each one names itself:

| Card                                | Raised when                                                                                               |
| ----------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `PERMISSION · FILE WRITE`           | A tool would write or change a file that no permission covers                                             |
| `PERMISSION · RUN COMMAND`          | A shell command the agent wants to run. The label says `(UNSANDBOXED)` where the fence is not holding     |
| `PERMISSION · PROTECTED PATH`       | Anything reads a path in the protected set — see [the floor](/docs/app/settings/permissions#floor)                     |
| `PERMISSION · SANDBOX`              | A fenced command tried to leave its fence. `NOT PRE-CHECKED` where the command was too long to read first |
| `PERMISSION · YOUR BROWSER PROFILE` | An app would read websites through your own signed-in browser profile                                     |
| `PERMISSION · CONNECTOR`            | An app would call a [connector's](/docs/app/extend/connectors) tools for the first time                              |
| `PERMISSION · ANOTHER APP`          | An app would start a conversation inside another app                                                      |

A card the platform raises outside any conversation — opening a
[terminal](/docs/app/use/panels#terminal), creating a [schedule](/docs/app/use/schedules),
being given a folder to work in, signing a connector in — is drawn at the foot
of the transcript instead, and its buttons name what they will do: **Deny**
beside **Open a terminal here**, or **Read** and **Read and write**, or **Sign
in**, or **Accept all**.

A few cards are asked once and remembered. The browser-profile card is one per
app. The connector card is one per app and connector. The terminal card is one
per app and folder. The rest ask each time unless you grant something durable.

Nobody is asked in your absence. Where a turn raises a card with no window
attached — a scheduled turn on a machine you are not at — it does not sit and
wait: the turn fails at once, says why, and sends a notification.

## The permission level {#level}

The level answers one question: how much runs without asking. It is set for
every app at once at the top of the Permissions page, and each app may have
its own — from its group on the same page, from its own settings page, or from
the level beside the `+` in the composer, which always shows the level in force
for the app you are talking to. A fresh install is **Supervised**.

There are three:

**Supervised** — Asks before it changes anything on this computer, and before it
reaches anything off it.

**Auto** — Never asks. Runs everything inside the app's workspace and the
folders you granted, reaches websites and connectors without a card, and has
every shell command, and every file it would read or change outside those
folders, reviewed first. What the review does not clear is refused, and the
agent is told why.

**Full access** — Never asks, and reviews nothing. Everything a conversation
can answer runs, anywhere on the computer.

Reading a file inside a folder the app may already read is silent at every
level; that is not what the level is about. What moves is everything else:

|                                            | Supervised        | Auto           | Full access |
| ------------------------------------------ | ----------------- | -------------- | ----------- |
| Change a file inside a granted folder      | asks              | silent         | silent      |
| Read or change a file outside them         | refused           | reviewed first | silent      |
| Read a protected path                      | asks              | reviewed first | silent      |
| Run a shell command                        | asks              | reviewed first | silent      |
| An app's own tool that changes something   | asks              | silent         | silent      |
| An app's own tool that sends data out      | asks              | silent         | silent      |
| Read websites through your browser profile | asks once per app | silent         | silent      |
| Use a connector                            | asks once per app | silent         | silent      |

A per-app level may be lower or higher than the global one; "everything on
Auto except this app" is as ordinary as its opposite. There is no level for
one conversation, because a permission that lasts one conversation is a
permission nobody can find afterwards.

### What Auto's review does {#review}

At **Auto**, a shell command is read before it runs, in two stages. First a
parser with a table of commands that read, search, report, or change only
what sits under the working folder — `ls`, `cat`, `grep`, `git status`,
`git add`, `mkdir` and about a hundred more, each with the flags that would let
it run a program or reach elsewhere ruled out — passes those through. A
redirection, a substitution, a variable, an unquoted wildcard, or a path that
leaves the working folder is never passed. Anything the table does not cover
it hands on rather than guessing.

Second, the model you are talking to reads the command — or the file the
agent would read or change outside its granted folders — against what you
actually asked for, and judges three things separately: how risky it is,
whether you asked for it, and whether it does what it was meant to do. An
action judged low risk runs. An action judged risky runs only where you asked
for exactly that; one judged destructive never runs. Nothing at Auto raises a
card: what the review does not clear is refused, the agent is told the
reviewer's reason, and the refusal is in the session's record.

One rule holds here and is worth knowing: **a review that cannot be obtained
is not an approval**. A session whose model is not available, an engine that
is away, a review that itself failed — every one of those refuses the call,
with the reason.

## What no level reaches {#floor}

Some things ask whatever the level is set to, **Full access** included. This is
the floor, and it is short on purpose:

- **Anything asked outside a conversation** — creating a schedule, granting a
  folder, signing in to a connector, linking a development app. There is no
  conversation to answer in, so the level has nothing to answer for you.
- **An app's own request.** An app declares a kind of ask precisely because a
  person has to act — the browser asking you to solve a challenge in the tab
  in front of you. Those are never answered automatically.
- **A card your own click raised.** The terminal card is one. A click is
  already you; answering it for you would remove the only consent there is.

And two things are refused outright, at every level, and are not cards at all:
a write into Hearthscale's own data folder or its apps folder, and a call
whose arguments do not match what the tool says it takes.

## The sandbox {#sandbox}

The sandbox is the fence around what a shell command may write, read and
reach. It is a separate thing from the level: the level decides when you are
asked, the sandbox decides what is possible. Its state is the first row on the
Permissions page, and it says which mechanism is holding the fence.

**Windows.** A dedicated sandbox account, filesystem permissions and a network
fence, provisioned once by an elevated step. Where that step has not been run,
the row offers **Set up (administrator)**; it asks for administrator rights,
and a restart of Hearthscale applies it. This is the only platform with a
setup step.

**macOS.** Apple's own `sandbox-exec`, with a profile written for each
command, and a loopback-only network rule in front of it. Nothing is installed
and there is no setup step. Two things are worth knowing on this platform:
`sandbox-exec` is marked deprecated in Apple's manual page and is still what
comparable tools ship; and macOS grants access to Desktop, Documents and
Downloads to an application, not to a sandbox profile, so a fenced command
reading `~/Documents` can raise a system prompt attributed to Hearthscale that
no card of ours can answer.

**Linux.** bubblewrap, with the filesystem bound read-only and carved open
where it needs to be, the network unshared and bridged through a proxy, and a
seccomp filter. Three programs must be on the machine — `bwrap`, `socat` and
`rg` — and each one is a named error when it is missing; the status row says
which. We ask for them, we do not ship them. Ubuntu 23.10 and later also block
the unprivileged user namespaces bubblewrap needs, which is fixed by a
`sysctl` or an AppArmor profile; [Install](/docs/app/start/install) carries both.

One consequence of the fence is worth stating plainly: on Linux a fenced
command has no route out of its own network namespace, so a development server
the agent starts under it cannot be reached from your browser. A server
started in the [terminal panel](/docs/app/use/panels#terminal) can, because the
terminal is not fenced.

And one honest limit. For reading and writing files, Hearthscale resolves the
absolute path itself, so the protected list holds at every level whatever the
sandbox is doing. For a shell command it does not resolve a path — the
sandbox's own policy carries the lists. Where the row says the sandbox is not
enforced, nothing carries them for a command: at **Supervised** the card is
the only thing between the model and your files, at **Auto** the review is, and
at **Full access** there is nothing.

## The terminal's grant {#terminal}

Opening a terminal is its own permission, and it is not confinement. The
folder in the grant is where the shell _starts_; `cd` leaves it on the first
command, and nothing stops that. The card says so before you answer.

Nor is it something an app can reach: no tool and no agent can write to a
terminal. The terminal is opened by you, in a window, and the app named in the
grant is the window the tab lives in.

Granted folders are listed under **Terminals** and revoked there like anything
else.

## Access {#access}

Everything every app currently holds, grouped by app, filterable by app,
folder or connector. Each group counts what is in it, and each row carries
**Revoke**.

- **Local files** — every folder and file the app may read, or read and write.
- **Websites** — one row per app that may read websites through your own
  browser profile. There is one row, not one per site, because the permission
  is your profile.
- **Connectors** — which connectors the app may call.
- **Terminals** — the folders a terminal may start in.
- **Panels** — panels this app shows inside another app.
- **Other** — anything that fits none of the above, such as starting a
  conversation in another app.

**Grant a folder** at the top of the list picks a folder on the machine
Hearthscale runs on and grants it to an app you name, to read or to read and
write.

**Revoke every permission of this app**, on the app's own page, drops its
grants. It does not detach its connectors, because an attachment is a wiring
choice and not a permission — but it does drop the permission to use them, so
the next connector call asks once more.

Revoking an app that shows panels inside other apps also removes those panels
from the windows they were in. The page says so under the switches.

## File readers {#readers}

Some apps can read a file format — a spreadsheet, a slide deck — and offer
that ability to every other app. By default an app's reader serves only that
app. This section lists each format that has been claimed and lets you promote
one app to serve every app for it, or take the promotion back.

The section appears only where an installed app claims a format.

## Left behind {#leftover}

When an app's folder goes but its conversations, grants, connectors or data
are still on disk, a row appears here naming what is left and offering to
remove it. Nothing is touched until you ask: an app whose folder merely moved
keeps everything it had.

## The record {#record}

Every call is recorded in the conversation's own log, including the ones that
ran without asking, and the entry says how it was decided — by a permission
you granted, by the level, by the review, by the app's manifest, or by the
sandbox. A level silences the question, never the record. Where a review ran,
what the reviewer judged and which model judged it are recorded with it.
