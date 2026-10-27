---
title: Troubleshooting
description: Find the cause of missing models, failed tools and connection problems.
---

Start with the message nearest to the problem: the provider's status, a permission refusal, a connector's error, or the model's row in the Server.

## No model is available {#models}

Open **Settings → Providers**. Check that the provider is ready, that it lists models, and that the model meets the app's needs. An app that uses tools needs a model that accepts tool definitions.

For local models, open the Server window and check **My models** and **Runtime**. See [Server troubleshooting](/docs/server/troubleshooting).

## The local Server is not reachable {#daemon}

Look at **This device** in **Settings → Providers**.

- If you stopped the Server while **Start Server automatically** is off, the row says "Server stopped". **Start** starts it.
- If the Server cannot start, or stops five times within ten minutes, the row says "Server stopped" with the reason. Read the Server log, fix the cause, then choose **Retry**.

If the row says that another program holds port **7283**, find that program before you restart Hearthscale. Only one local Server can use the port.

## An app cannot use a tool

Check these in order:

1. The app that offers the tool is enabled. For a headless app, it is also switched on for your app under **Headless apps** on your app's settings page.
2. The connector is connected and its tools are accepted.
3. The connector is attached to the app.
4. The connector is switched on for the app, in the composer's **+** menu or on the app's settings page.
5. At **Supervised**, you allowed the call when it asked.

When Auto's review refuses a call, it gives a reason. Address that reason before you change the permission level.

## A file cannot be read

Check the attachment, and the folder access in **Settings → Permissions**. For a file outside the folders you gave the app:

- **Supervised** asks you first.
- **Auto** sends the read to a review before it runs.
- **Full access** reads it without asking.

Folders that hold credentials or a browser profile stay closed at every level except **Bypass all permissions**. If the file format cannot be read, export the file to a supported format and attach that copy.

## An automated task did not finish {#a-task-an-app-ran-on-its-own-did-not-finish}

Open the task's conversation in the app that ran it and check where it stopped. In Schedules, click a run's row to open its conversation, if the run created one. Check that the computer was awake, the app was enabled, the model was reachable and every connector the task needs was signed in.

## Find the data folder {#data}

| Operating system | Platform data folder                                 |
| ---------------- | ---------------------------------------------------- |
| Windows          | `%LOCALAPPDATA%\Hearthscale\platform`                |
| macOS            | `~/Library/Application Support/Hearthscale/platform` |
| Linux            | `~/.local/share/hearthscale/platform`                |

On Linux, when `XDG_DATA_HOME` is set, the folder is `$XDG_DATA_HOME/hearthscale/platform`. A development copy of Hearthscale may use a separate data folder.

Inside `platform`:

- `skills` holds your skills.
- `prompt` holds the instructions every agent reads ([Conversations and projects](/docs/app/use/conversations#projects)).
- `logs` holds the daily logs, in one folder per month.

Beside `platform`:

- `inference` holds the Server's data.
- `desktop` holds the desktop app's files.
- `shared` holds your themes, fonts, icon sets, keybindings and appearance.

To move `platform` and the settings in `shared` to another computer, use
`hearthscale backup` and `hearthscale restore` ([Move a profile](/docs/developers/reference/cli#backup)).
The backup leaves out the Server's data, the desktop app's files and every
secret.

Do not keep this data in a folder that Dropbox, OneDrive or a similar service syncs. Do not delete the data folder as a first step to fix a problem: it holds your conversations and app data.

## Find the logs {#logs}

The platform log is `platform/logs/YYYY-MM/YYYY-MM-DD.log`. The Server's log is `inference/logs/hearthd.log`.

Before sharing a log excerpt, check it for private paths, identifiers and other details you don't want to disclose.
