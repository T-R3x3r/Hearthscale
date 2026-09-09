---
title: Marketplace
description: What the catalogue lists, what a listing tells you before you download anything, how an install works, and what an install does not grant.
section: Extending
order: 70
---

The Marketplace is where apps, plugins and connectors come from. It is the
button at the foot of the sidebar and the **Marketplace** row in settings.

## What it lists {#catalogue}

Three groups, in this order: **Apps**, **Plugins** and **Connectors**. Each
row carries the entry's own picture, its name, its description, and on the
right either its version, the word **Installed**, or a warning that it does
not fit this build — **Needs a newer Hearthscale** or **Built for an older
Hearthscale**, with the two version numbers named. Neither of those offers an
Install button.

A fresh install starts from the catalogue that ships inside Hearthscale: Ash,
the chat app; Artifacts, a plugin; and a GitHub connector.

Opening the Marketplace is what fetches a fresh catalogue. After that,
Hearthscale re-checks it at start-up and every six hours — but only while
something you installed came from it. A machine that installs nothing from the
catalogue is never checked in on. The request carries the identifier of the
copy you already have and nothing else: no account, no install list, no
machine identifier, no query string.

A first run with no network lists what ships and installs nothing. A listing
is not an install, and every artefact is a download, so those rows can be read
offline and none of them can be taken. Where the catalogue could not be
reached, the entry page says so in place of the install button: "Hearthscale
needs a connection to install this".

## What a listing tells you {#listing}

An entry page for an app or a plugin holds **What it asks for**: one row per
fact, drawn from the manifest, before anything is downloaded. Those are the
same facts you will be asked to agree to on the [enable
card](/docs/apps/#enable) once the app is installed, so there is no surprise
between the two.

An entry page for a connector holds **The server** instead: its transport, its
URL or the command it runs, and the scope it will ask for.

Under that is the provenance line, made only of what the entry itself carries:

```
Published by jane · github.com/jane/hearthscale-notes · MIT · 1.2.0 · since 2026-08-20
```

The licence is printed word for word and is never matched against a list,
ranked or interpreted; "Proprietary" prints as readily as "MIT". Where the
source is not public the line says "source not public" and prints the rest.

Where an entry recommends other entries, they are listed under the install
button with **Clear** and **Keep** on each, so you decide what comes with it.

## Installing {#install}

Press **Install**. The four steps are drawn as words rather than a bar:
**Downloading…**, **Checking…**, **Unpacking…**, **Installed**.

Hearthscale downloads the artefact, checks it against the hash the catalogue
published, unpacks it aside, and only then puts it in place. It then re-reads
the manifest for itself and refuses an entry whose facts do not match what the
manifest actually says — the installer is the authority, not the listing.

**Nothing is ever installed automatically.** An update to something you
already have is offered and waits, because a new version can widen what it
asks for; where it does, the app stops and shows you the difference before it
runs again.

## What an install does not grant {#grants}

Installing an app puts its folder in place and nothing else. It does not
enable the app, and it grants it nothing: enabling is a separate act with the
facts in front of you. Installing a connector switches it on and leaves it
unauthorised until you sign in.

The catalogue asserts two things about an artefact, both checkable, and
neither of them a promise of safety: that its hash matches, and that it came
from a release in the repository the entry names. **It does not assert that
anyone has read the source.** There is no reviewed badge, no rating and no
review queue, and none of the three is planned into any surface here.

What carries safety instead is the three things you can see: the facts on the
listing, re-derived by the installer; the enable card, which shows you the
difference when an app asks for more; and the [sandbox](/docs/permissions/#sandbox).

## Packaging an app {#packaging}

An app is a folder with an `app.json` in it. `hearthscale pack` writes that
folder into one `<id>-<version>.zip` with the contents at the root of the
archive, and prints the release tag it expects and the exact list of facts a
listing would publish — so an author can read what the card will say before
anything is published anywhere.
