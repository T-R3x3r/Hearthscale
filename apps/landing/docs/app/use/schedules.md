---
title: Schedule a task
description: Run a prompt later or repeat it on a schedule.
---

Open **Schedules** in the sidebar to create a task that runs in one of your apps. A schedule chooses the prompt, app, model and time; its runs appear as conversations you can inspect.

## Create a schedule {#author}

::::steps
:::step

### Open a new schedule

Choose **Create** in Schedules. Give it a title and write the prompt the app should receive.

> Read the notes in this project's folder. Write a short weekly summary of completed work and open questions.

:::
:::step

### Choose where it runs

Under **Details**, select the app. Choose a new conversation for each run or a continuing conversation. Set a project and model if needed.
:::
:::step

### Choose when it runs

Under **Frequency**, choose a recurring time or a one-time date. New schedules created here use the host computer’s timezone. Choose whether notifications should cover every run, failures only or no runs.
:::
:::step

### Save and inspect it

Choose **Create**. Open the schedule to review its next run. After changing an existing schedule, choose **Save**.
:::
::::

:::figure{caption="A schedule brings the prompt, app, model and timing together. It starts running only after you choose Create."}
![A new schedule editor with title, prompt, app, conversation, model, repeat time and notification controls.](/docs/images/schedule-draft.jpg)
:::

## Ask an app to schedule something {#agent}

Attach the Schedules connector to the app, then describe the task and timing in a conversation.

> Every weekday at 9 am in Europe/Berlin, start a new conversation and summarize the notes in this project. Notify me if the task fails.

Check the resulting schedule in Schedules before relying on it.

## Pause and review {#manage}

Use **All**, **Active** and **Paused** to find schedules. **Completed** shows runs; open one to inspect its conversation. The schedule's details include a pause switch and **Remove**.

An app may also suggest a schedule. Suggestions do not run until you add them. App-declared schedules can have fields controlled by their publisher.

## What needs to stay running? {#running}

The computer hosting the app must be awake with Hearthscale's platform running. Its model provider and connectors must be available. A missed run follows the schedule's catch-up policy; do not assume every missed occurrence will replay.

A scheduled task uses the app's permissions. If it needs an approval while no window is available to answer, it cannot complete that action. Inspect the run's reason and grant only the access the task needs before trying again.

Disabling the Schedules app stops its timers. Re-enabling it resumes scheduling according to each schedule's catch-up behavior.
