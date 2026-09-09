---
title: Schedules
description: What a schedule is, who creates one, how to read the list, and how to switch one off or remove it.
section: Everyday use
order: 60
---

A schedule is a turn that starts by itself. Hearthscale's own core owns the
timer, the record and the firing, so a schedule runs whether or not the app
that asked for it is open and whether or not you are looking at it.

## Who creates one {#author}

You do not write schedules in settings, and there is no form to fill in. You
ask for one in a conversation, in your own words — "remind me every weekday
morning to look at the inbox" — and the agent creates it through the schedules
plugin.

Two things follow from that:

- The first time an app creates a schedule, Hearthscale asks. The card is
  raised in the conversation you are in and names the app that is asking. The
  permission is recorded against that app and is listed and revocable on the
  [Permissions](/docs/permissions/) page.
- A schedule belongs to the app that created it. It runs later under that
  app's own permission level and its own sandbox, and no app can list, change
  or remove another app's schedules.

An app may also declare a schedule in its manifest. That kind is part of what
you agreed to when you [enabled the app](/docs/apps/#enable), and it goes when
you disable it.

## The list {#list}

**Settings → Schedules** lists every schedule on this computer. With none, it
reads "No schedules yet."

Each row holds:

- what it does — the words the schedule will send, or **Heartbeat** where the
  app is checking in on an idle conversation rather than sending a prompt;
- the app it belongs to;
- when it last ran, or **has not run yet**;
- and, on the right, when it runs: a cron expression with the timezone it was
  written in, like `0 9 * * 1-5 (Europe/Berlin)`, or a plain interval like
  `every 2h`.

The same rows appear under **Schedules** on the app's own settings page.

## Switching one off, and removing it {#revoke}

A schedule you asked for carries two controls: a switch, which stops it firing
without forgetting it, and **Remove**, which deletes it.

A schedule the app declared in its manifest carries neither, because it is not
yours to delete — it is part of the app. Disabling the app is how it goes.

A schedule whose app is waiting on something does not fire and does not fail
silently: where an attached connector needs signing in again, the turn is put
off, the app writes one line saying so and sends one notification, and it does
not try again until you have fixed it.
