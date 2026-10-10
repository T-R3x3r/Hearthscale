---
title: Run tasks on a schedule
description: Let an app run a task for you every day, every week or once at a set time, and read what each run did.
---

The **Schedules** app runs a task for you at the times you choose: it starts a new conversation in the app you pick, such as Ash, and gives it your instructions. Use it for a morning summary, a weekly reminder or a check that should happen while you do something else. Install it from the [Marketplace](/docs/marketplace).

:::figure{caption="Schedules lists each task with how often it runs, the app it runs in and when it runs next."}
![The Schedules app in a tile, with the title Scheduled tasks, the Create button, the search field, the All, Active, Paused and Completed filters, and three scheduled tasks with their rhythm, app and next run.](/docs/images/schedules-light.jpg)
:::

## Create a schedule {#create}

Choose **Create**, then fill in the form:

- **Title**, and the prompt: what the app is told each time it runs.
- **App**: the app the conversation runs in. With an app that has projects, **Project** files each run in one.
- **Model**: **Automatic**, or the model to use.
- **Repeat**: **Daily**, **Weekdays**, **Weekly**, **Monthly**, **Once** or **Custom**, with the day and the time under **On** and **At**. **Custom** shows the rhythm in words as you set it, and **Advanced** takes a cron expression.
- **Notifications**: **All runs**, **Failures only** or **None**.

Choose **Create** to save it. A run time that passes while your computer is asleep or Hearthscale is not running is skipped. A schedule an agent makes for you can instead run a missed time once, when Hearthscale is back.

You can also ask for a schedule in a conversation:

> Every Friday at 17:00, look through the notes in my Documents folder and list the tasks I have not done yet.

The agent sets it up with Schedules' tools; at **Supervised** it asks you first.

## Keep track {#list}

The list shows each schedule with how often it runs, the app it runs in and its state, such as "Next run in 3 h", "Running now" or "Paused". Search by title, app or prompt, or filter by **Active** and **Paused**. **Completed** lists the runs, newest first; click one to open its conversation.

A schedule's **⋯** menu holds **Run now**, **Pause** or **Resume**, and **Delete**. Click a schedule to open it: change it and choose **Save**, or **Back** returns to the list. Its **Runs** section lists each run with how it went, such as "Ran" or "Failed", and the time; click a run to open its conversation. Deleting a schedule asks first and keeps the conversations it started.

A notification tells you when a run finishes or fails, as you chose; click it to open the run's conversation.

## Suggestions {#suggestions}

Schedules suggests a few schedules for the apps you have, and an agent can suggest one in a conversation. A suggestion waits in the list until you choose **Add**, or **Dismiss** in its **⋯** menu; a dismissed suggestion does not come back.

## How a run works {#runs}

Each run starts a new conversation in the schedule's app, titled with the schedule's name and the time, and runs at that app's [permission level](/docs/app/settings/permissions#level). A request it raises waits until you answer it in a window. Schedules runs in the background from the moment Hearthscale starts, so a schedule runs while Hearthscale's window is closed, as long as Hearthscale is running.

When the schedule's app is removed, disabled or has no agent, the schedule switches off at its next run time, a notification says that the run could not start (unless its notifications are **None**), and its state says why, for example "Paused: Ash is not installed, not enabled, or has no agent".
