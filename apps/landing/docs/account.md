---
title: Account
description: What an account is for, what it is not needed for, signing in, linking a computer, and the account menu on the title bar.
section: Start here
order: 20
---

**The account is for a remote engine, and for nothing else.**

On one computer, Hearthscale's parts find each other over the loopback
interface with no account, no sign-in and no network, and they always will.
**No online sign-in is required for local use**; linking an account is
optional, and "the account service is unreachable" is an ordinary state, not
an error.

What an account buys is one thing: another computer of yours can serve models
to this one without you copying an address between them. It lists your
computers so they can find each other. It grants nothing, it pairs nothing,
and nothing local depends on it.

## The account menu {#menu}

The person mark in the title bar opens it. It has four readings.

**Not linked.** One row, **Sign in and link**, and one line of fact under it:
"Linking lists your computers so they can use each other for inference.
Everything here works without an account."

**Linking.** "Waiting for approval in your browser…", a row that re-opens the
approval page, and **Cancel**. A link is valid for ten minutes and is
abandoned if Hearthscale restarts; pressing **Sign in and link** again starts
a fresh one.

**Linked.** Your account name, then **Your computers** — one row per device
with its name and which of the two kinds it is — then **Unlink**. The list is
read-only about the other rows: a computer can only remove itself, so there is
no control here that deletes one of your other machines.

**Linked, and the account service unreachable.** The word **Linked** with no
name — nothing on this computer keeps one — and one plain line: "Your computer
list is not available right now." There is no error card, no retry spinner,
and no unlink in this state.

## Signing in {#signin}

There is exactly one place to sign in, and it is the approval page a device
sends you to. Pressing **Sign in and link** opens your own browser on that
page; signed out, it offers one button, **Continue with Google**; signed in,
it asks you to approve this computer, and the client picks the approval up and
finishes.

The sign-in happens in the browser you normally use, never in a window inside
Hearthscale. There is no separate account website and no other page on that
origin that needs a session.

## Each program links itself {#programs}

A computer running the full download has two identities: the platform, which
is what the client links, and the engine, which links itself from the
Hearthscale [Server](/docs/server/) window's own **Sign in & link** button or
from its own command line. One program, one identity — the account menu never
links the engine for you.

A machine with no screen links from the command line and opens the printed
approval URL in a browser anywhere.

## Adding another computer {#computers}

Linking is not the whole of it, and no surface here claims otherwise. Serving
models from a second computer takes four acts, in this order:

1. Sign in and link this computer.
2. Sign in and link the other computer's engine, from its own window or its
   own terminal.
3. Add the computer on the [Providers](/docs/models/#providers) page.
4. Answer the question on that computer — the Hearthscale Server window asks
   there, or, on a machine with no screen, its terminal does.

What the account removes is step three's address: the endpoint id, the relay
and the IP addresses you would otherwise have to carry across by hand. Neither
the link nor the approval goes away, and the second computer is never
discovered automatically.

Adding a computer publishes this computer's address to a directory so that the
two can meet; the page says so under the button. No address is ever typed and
none is stored.

The row for a computer says which of four things is happening, in words:
waiting for that computer to approve this one; ready, with the models it
serves; "has not approved this computer" — approve it there, then check again;
or "did not answer", which means it may be off or not on a network this one
can reach. A computer that has not approved stays that way until somebody
approves it. There is no timer, no first-turn exception and no automatic
approval for a computer on the same account.

Adding a computer neither replaces nor disables the engine on this one. Two
computers serve at the same time, and a remote one that is unreachable is one
unreachable provider — the models on this machine keep answering.

## Unlinking {#unlink}

**Unlink** removes this computer's row from your account. It touches nothing
else: no pairing, no permission, no conversation, no connector. It does not
change which engines talk to which, because the account never authorised those
connections in the first place — the engine's own approval did, and revoking
one is done on the computer that granted it.

Where the account service cannot be reached, the unlink is kept rather than
forced, because a computer can only remove itself and there would be nothing
left to do it with.
