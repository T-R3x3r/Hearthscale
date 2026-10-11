---
title: Run tasks on a schedule
description: Schedule tasks to run once or repeat, choose an app and model, and review the results.
---

The **Schedules** app runs tasks at the times you choose. Each run starts a new conversation in an app such as Ash and sends it your instructions. Use it for a morning summary, a weekly reminder or a recurring check while you do other work. Install Schedules from the [Marketplace](/docs/marketplace).

:::figure{caption="Schedules lists each task with how often it runs, the app it runs in and when it runs next."}
![The Schedules app in a tile, with the title Scheduled tasks, the Create button, the search field, the All, Active, Paused and Completed filters, and three scheduled tasks with their rhythm, app and next run.](/docs/images/schedules-light.jpg)
:::

## Create a schedule {#create}

Click **Create** and fill in the form:

- **Title** and **Prompt**: name the task and write the instructions for each run.
- **App**: choose the app that runs the task. If it has projects, use **Project** to save each run's conversation in one.
- **Model**: use **Automatic** or choose a model.
- **Repeat**: **Daily**, **Weekdays**, **Weekly**, **Monthly**, **Once** or **Custom**, with the day and the time under **On** and **At**. **Custom** describes the schedule as you edit it. Open **Advanced** to enter a cron expression.
- **Notifications**: **All runs**, **Failures only** or **None**.

Choose **Create** to save the schedule. Runs missed while your computer is asleep or Hearthscale is not running are skipped. A schedule created by an agent can instead be set to run once when Hearthscale resumes, to catch up on missed runs.

You can also ask for a schedule in a conversation:

> Every Friday at 17:00, look through the notes in my Documents folder and list the tasks I have not done yet.

The agent creates the schedule with Schedules' tools. At **Supervised**, it asks for permission unless you have already given the tool lasting permission.

## Manage schedules and runs {#list}

Each schedule shows its frequency, app and status, such as "Next run in 3 h", "Running now" or "Paused". Search by title, app or prompt, or filter by **Active** and **Paused**. **Completed** lists runs with the newest first. Click a run to open its conversation, if it started one.

Use a schedule's **⋯** menu to **Run now**, **Pause** or **Resume**, or **Delete** it.

To edit a schedule, click it, make your changes and choose **Save**. **Back** returns to the list. The **Runs** section shows each run's time and result, such as "Ran" or "Failed". Runs that started a conversation link to it.

Deleting a schedule asks for confirmation. The conversations it started remain available.

Notifications report finished or failed runs according to your chosen setting. Click a run's notification to open its conversation, if it started one.

## Suggestions {#suggestions}

Schedules suggests tasks for your installed apps, and an agent can suggest one in a conversation. Suggestions stay in the list until you choose **Add** or **⋯ → Dismiss**. Dismissed suggestions do not return.

## How a run works {#runs}

Each run starts a new conversation in the selected app, titled with the schedule's name and the time. It uses that app's [permission level](/docs/app/settings/permissions#level). Permission requests wait for your answer in a Hearthscale window. Requests raised with no window open wait until you open one; otherwise, unanswered permission requests expire after ten minutes.

Schedules starts in the background with Hearthscale. Tasks can run with the window closed, as long as Hearthscale is still running.

If the selected app is removed, disabled or has no agent, the schedule pauses at its next run time. A notification reports that the run could not start, unless notifications are set to **None**. The schedule shows the reason, for example "Paused: Ash is not installed, not enabled, or has no agent".
