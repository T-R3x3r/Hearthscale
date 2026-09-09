---
title: Server
description: Hearthscale Server — what a computer lends when it runs one, the dashboard window and its pages, how another computer is approved, and how a new version is installed.
section: Extending
order: 120
---

Hearthscale Server is the program that runs the models. It holds the engines,
the model library and the dashboard where all of that is managed, and it has a
window and a tray icon of its own.

**Every install has it.** The full Hearthscale download carries it inside, and
the client starts it hidden at launch with no tray of its own, so one program
supervises the engine on every machine. The button in the client's title bar
with the processor mark opens its window; nothing starts a second copy.

The separate **Hearthscale Server** download is the same program on its own:
the engines, the model library, the dashboard and the tray, with no client. It
is what you install on a computer whose job is to serve models.

## What a computer lends {#lends}

Its models and its compute, and nothing else. Providing a model never makes a
computer's files, processes or credentials reachable, and that is not a
setting — it is how the two halves are split. The engine holds weights and
answers generations; everything that acts on a computer lives in the other
half, on the computer whose owner is present to govern it.

Two computers serve at the same time. Adding one neither replaces nor disables
the engine on the computer you are sitting at, and removing one leaves
everything else where it was.

## Approving another computer {#approve}

A computer that has not been approved is refused the moment it dials, and the
attempt is recorded rather than held open. That record does not expire.
Nothing is ever granted automatically, there is no timeout that becomes a yes,
and there is no first-run exception.

Where a screen exists, the Hearthscale Server window raises the question as a
popup and you answer it there. Where none does, the pending request is printed
by the daemon and answered from its command line. Once you have approved, the
other computer connects on its next attempt.

The question is asked on the computer being asked for, never on the computer
asking, and a granted computer never learns who else has been knocking.

## What an approved computer may do {#planes}

Two separate surfaces, and this is the whole security rule: **one reads the
catalogue and uses models; the other changes the host.** A computer you
approved reaches the first and never the second.

So an approved computer can list the models this one holds and run turns on
them. It cannot load a model, unload one, download one, delete one, change a
load setting, install an engine or quit the daemon. Those belong to the second
surface, which answers only on this computer's own loopback interface and only
with a token held by the operating system's keychain. A page in your browser
reaches neither.

## The dashboard {#dashboard}

Open it from the processor mark in the client's title bar, or from the
Server's own tray. It has seven pages.

**Discover** — search Hugging Face, or paste a URL, with the curated set shown
first. A search runs on a keystroke you made; nothing polls anybody in the
background.

**My models** — the library: name, publisher, size, quantisation, context,
capabilities, state, and where each one is on disk, with **Delete**, a
per-model defaults gear holding the load settings, and the one control that
picks which model describes pictures for models that cannot see them.

**Loaded** — what is resident now, with the load configuration that was
resolved, the context length the engine actually allocated, its tokens per
second, a keep-alive countdown, a pin and **Stop**. Stop refuses while the
model is answering. A model you loaded here is pinned and stays; a model a
turn caused to load carries a keep-alive that resets with every request and is
swept when it expires.

**Runtime** — the engine set, the build each one carries, and the hardware
survey with its reason for each. Where an engine cannot run on this machine
the page says why, in words, rather than shrugging. There is no update control
here: an engine moves with the version of Hearthscale you have.

**Local API** — the loopback endpoint, the one bearer token with a copy
button, and a line saying it works on this machine only, beside the loading
and keep-alive settings.

**Surfaces** — who is consuming this engine: each linked platform and each
approved computer, the models each holds, and **Revoke**.

**Account** — this engine's own link. Each program links its own identity; see
[Account](/docs/account/#programs).

The window shares the client's appearance: a theme, a colourway or a scheme
chosen in the client is the one this window opens with.

## Installing it {#install}

On Windows, the Hearthscale Server download is a small installer that reads
the release, fetches the package behind it, checks it and hands over. Its list
is two steps — where it installs, and one line naming what the machine lends
and what can reach it — because a server has no client to run an account step
or a model step in.

On macOS it is a disk image, and on Linux an AppImage. Neither has an
installer window, so neither has the two-step list.

Closing the window leaves the daemon serving; that is the point of it. A
Hearthscale Server you installed on its own owns its tray and labels it **Quit
Hearthscale Server**, and that is what stops it. Quitting the client stops the
Server copy the client started, and does not stop one you installed yourself.

## Installing a new version {#update}

**Run the current installer over the old one.** Hearthscale Server carries no
updater of its own: the client's updater is the client's, and a second update
mechanism with a second signing key and a second manifest would be two update
paths for one version. The dashboard prints the version it is running, so you
can always see which one that is.

Uninstalling it removes the program and its window's own data. It leaves the
model library where it is and names that folder on screen before it removes
anything, because gigabytes of weights are not something to delete on an
assumption.
