---
title: Run tasks on a schedule
description: Schedule tasks to run once or repeat, choose an app and model, and review the results.
---

Install **Schedules** from the [Marketplace](/docs/marketplace) to run tasks
once or repeatedly. Each run starts a conversation with your instructions.

:::figure{caption="Schedules lists each task with how often it runs, the app it runs in and when it runs next."}
![The Schedules app in a tile, with the title Scheduled tasks, the Create button, the search field, the All, Active, Paused and Completed filters, and three scheduled tasks with their rhythm, app and next run.](/docs/images/schedules-light.jpg)
:::

## Create a schedule {#create}

Choose **Create** and set:

- **Title** and **Prompt**: the name and instructions.
- **App**, optional **Project**, and **Model** or **Automatic**.
- **Repeat**, day and time. **Custom** offers more choices; **Advanced** accepts cron.
- **Notifications**: all runs, failures only or none.

Choose **Create** to save. Missed runs while asleep or stopped are skipped.
Agent-created schedules can instead catch up once when Hearthscale resumes.

You can also ask in a conversation:

> Every Friday at 17:00, list unfinished tasks from my Documents notes.

Tool calls follow the conversation's permission level.

## Manage schedules and runs {#list}

Search by title, app or prompt, or filter **Active** and **Paused**. Click a
schedule to edit and **Save**. Its **…** menu offers **Run now**, **Pause**,
**Resume** and **Delete**. Deleting requires confirmation and keeps past conversations.

**Completed** lists recent runs. Click a run or its notification to open the
conversation, if one was created. Each schedule also has a **Runs** history.

## Suggestions {#suggestions}

Choose **Add** to accept a suggested schedule or **… → Dismiss** to remove
it. Dismissed suggestions do not return.

## How a run works {#runs}

Runs use the chosen app's [permission level](/docs/app/settings/permissions#level).
Unanswered permission requests expire after ten minutes, except requests
raised with no window open, which wait until you open one.

Schedules runs in the background while Hearthscale is running, even with the
window closed. If the selected app is removed, disabled or lacks an agent,
the schedule pauses at its next run and shows why. A notification appears
unless notifications are set to **None**.
