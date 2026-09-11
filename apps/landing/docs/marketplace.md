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

## Writing an app {#authoring}

An app is a folder: `app.json`, the manifest; `backend.js`, the half that
runs beside the platform with the tools and the calls it registers; and,
where the app draws something, a page. `create-hearthscale-app <name>` writes
the smallest one that runs, and `hearthscale dev` inside the folder links it
into a running Hearthscale and re-links it as it changes.

**The page.** An app's page is React on Hearthscale's own design system,
built by Vite from the `ui/` folder into the one `ui.js` and `ui.css` beside
the manifest; the window it runs in serves the design system's stylesheet
and the app's own, and nothing else. The page's default export receives a
client with `view` and `panel` to register what each surface draws, `call`
into the backend's handler, `events` from it, `panels.open` and
`panels.close` for the app's own tabs, and `open` for a link or one of its
sessions.

**Panels and instances.** `contributes.main` is the main view, and
`contributes.panels` the panels the right side offers. A panel with
`instances: "many"` opens once per key the page names, each in its own tab;
opening a key that is already open focuses it, and a title given with the
open renames the tab.

**Offering something to another app.** A manifest may carry `extends`, keyed
by the id of the app extended and holding data whose shape that app defines.
Hearthscale stores it and interprets nothing; the extended app reads every
block addressed to it. The Schedules app, for one, reads
`extends.schedules.suggestions` — a title, a prompt and a rhythm each — and
lists them under Suggestions with an Add button.

## Packaging an app {#packaging}

An app is a folder with an `app.json` in it. `hearthscale pack` writes that
folder into one `<id>-<version>.zip` with the contents at the root of the
archive, and prints the release tag it expects and the exact list of facts a
listing would publish — so an author can read what the card will say before
anything is published anywhere.
