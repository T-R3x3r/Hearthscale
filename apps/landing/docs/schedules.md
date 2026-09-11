---
title: Schedules
description: What a schedule is, where every schedule is listed and written, and how one is paused, changed or removed.
section: Everyday use
order: 60
---

A schedule is a turn that starts by itself. Hearthscale's own core owns the
timer, the record and the firing, so a schedule runs whether or not the app
it belongs to is open and whether or not you are looking at it.

## The Schedules app {#app}

**Schedules** is an app in the sidebar, installed with Hearthscale. It has no
conversations of its own: its page lists every schedule on this computer,
whichever app it belongs to, and its panel is where one is read and written.

The list carries a search field and four filters:

- **All** — every schedule;
- **Active** — the ones that will fire;
- **Paused** — the ones switched off;
- **Completed** — the runs that happened, newest first. A run opens the
  conversation it produced.

Each row names the schedule, the app it runs in, its rhythm in words, and
when it next runs, or that it is paused, or when a one-time schedule fired.
A row opens the schedule in the panel on the right; several can stay open
in their own tabs. **Create** opens a fresh one, and so does opening the
panel with nothing in it.

## Writing one {#author}

The panel holds the title, the words the app is told when the schedule
fires, and two cards:

- **Details** — the app it runs in, whether each run is a new conversation
  or one conversation continued, the project it files under, and the model
  it runs on. The model stays the app's default unless you pick one.
- **Frequency** — daily, weekdays, weekly on a day, monthly on a date, once
  at an instant, or a cron expression of your own, each with its time; and
  whether every run, only a failed run, or no run sends a notification.

**Create** makes it, and the panel becomes that schedule's own tab. On an
existing schedule, **Save** appears once a field changed. The header carries
the pause switch and **Remove**, and the runs the schedule had are listed
below.

A one-time schedule whose instant has already passed is refused, and so is
a cron expression that does not parse.

## Asking an app for one {#agent}

You can also ask for a schedule in a conversation, in your own words —
"remind me every weekday morning to look at the inbox" — and the agent
creates it through the Schedules app's tools. The first time an app does,
Hearthscale asks, in the conversation you are in; the permission is recorded
against that app and is listed and revocable on the
[Permissions](/docs/permissions/) page. A schedule made this way belongs to
the app that asked, runs under that app's own permission level, and appears
in the Schedules app like any other.

An app may declare a schedule in its manifest. That kind is part of what you
agreed to when you [enabled the app](/docs/apps/#enable): it is listed but
read-only, and it goes when you disable the app.

## Suggestions {#suggestions}

An app may offer schedules it thinks are worth having — a weekly digest, a
morning check. They appear under **Suggestions** at the foot of the list,
with **Add**; nothing fires until you add one.

## Switching the app off {#off}

The Schedules app has a switch in the header of its settings page, like every
app. Switching it off removes it from the sidebar and stops every timer on
this computer; switching it on brings the timers back, and a window that
passed in between is run or skipped as each schedule says.

A schedule whose app is waiting on something does not fire and does not fail
silently: where an attached connector needs signing in again, the turn is put
off, the app writes one line saying so and sends one notification, and it does
not try again until you have fixed it.
