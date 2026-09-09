---
title: Settings
description: The settings mode, its four groups, its search, and the Updates section — the version, Check now, Download and Restart.
section: Settings and privacy
order: 130
---

Settings is a mode of the window rather than a dialog. Open it with the gear
in the title bar or with `Ctrl+,` (`⌃,` on macOS): the sidebar becomes the
settings navigation and the conversation becomes one centred column under a
breadcrumb. **Back** at the foot of the navigation leaves it, and the gear
returns you to the page you were last on.

## The groups {#groups}

Four, in this order.

**General** — the client's own pages: General, Appearance, Keybindings,
Providers, Permissions, Schedules, Marketplace.

**Integrations** — what you connect: Connectors and Skills.

**Apps** — one row per app you installed.

**Plugins** — one row per [plugin](/docs/connectors/#plugins): the browser,
the schedules plugin, and anything else that publishes tools without a view of
its own.

A group with no rows draws nothing at all — no header, no placeholder row and
no greyed-out entry. On a machine with no apps installed, the navigation
simply reads General, Integrations and Plugins. Collapse the sidebar and each
header becomes a hairline between two runs of marks, because a rail that
narrow cannot carry a word.

The breadcrumb across the top follows you in: `Settings / Connectors /
<name>`, with the middle crumb returning to the list.

## Search {#search}

The field at the top of the navigation searches every page and every named row
in settings, plus your apps, your themes, your connectors, your permissions,
your schedules, your skills and every keyboard shortcut. Typing narrows the
navigation to the pages that hold a hit, so a group whose pages all fall away
disappears with them. A result takes you to the page and marks the exact row.

Escape clears the search; Escape again leaves settings.

## General {#general}

**Launch at startup** and **Start minimized** are drawn and do nothing. They
are designed and not built, and they are dimmed rather than hidden so that
what the page will hold is honest about what it holds today.

### Show onboarding {#onboarding}

**Show** runs the first-run cards again — "The first-run steps again. Each one
reads what this computer already has." They open as a card over whatever is on
screen, settings included. Every card reads live state, so a step you have
already done shows as done and a step you skipped is offered again. Nothing is
undone by opening it, and closing it before the last card records nothing.

An app with an introduction of its own carries its own **Show introduction**
row on its page; see [Apps](/docs/apps/#introduction).

## Updates {#updates}

The rest of the General page is the update surface, and its other half is one
mark in the title bar, left of the Server button, which appears only when
there is something to press: a download mark when a version is waiting, a
progress mark while it comes down, and a restart mark when it is ready. When
there is nothing to do, there is no mark — no banner, no toast and no
permanent chrome.

The section reads:

| Row                               | What it says                                                                                          |
| --------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `Hearthscale 0.1.0`               | The version this computer runs, with **Check now** beside it and, underneath, when the last check ran |
| `Update available · 0.1.1`        | With **Download**. The version text opens that release's notes in your browser                        |
| `Downloading`                     | With the percentage beside it                                                                         |
| `Ready to install · 0.1.1`        | With **Restart**                                                                                      |
| `Finishing 2 turns…`              | While the restart is draining, counting down                                                          |
| `Check for updates automatically` | The switch                                                                                            |

**You press every button.** Hearthscale never downloads a version on its own
and never installs one on quit. With the switch on, it checks once fifteen
seconds after it starts and then every six hours; with it off, it makes no
update network call at all. The check itself is one HTTPS request for the
release file: no identifier, no account, no body, and nothing about the
machine beyond what any HTTPS request carries. It ships on, because a product
whose first security fix never arrives is not a safer product.

Pressing Restart — from the row or from the title bar, they are the same
action — asks first:

> Hearthscale restarts to install 0.1.1.
>
> Running turns finish first, up to 30 seconds. Scheduled turns do not run
> while Hearthscale restarts.

Installing is a shutdown, not a kill. New work is refused, no schedule fires,
running turns are given up to thirty seconds to finish, the engine is stopped,
and then the new version is installed and Hearthscale starts again on it.

In a build you are running from source rather than from an install, the row
says so and does nothing else: "Updates run in an installed build."

The [Hearthscale Server](/docs/server/#update) download does not update
itself; running its current installer over the old one is how a new version is
installed there.
