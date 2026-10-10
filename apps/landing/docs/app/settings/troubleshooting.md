---
title: Troubleshooting
description: Find the cause of missing models, failed tools and connection problems.
---

Start with the message closest to the problem: the provider's status, a permission refusal, a connector's error, or the Server's model row.

## No model is available {#models}

Open **Settings → Providers**. Check whether the provider is ready, whether it lists models and whether the model meets the app's requirements. An app that uses tools needs a model that accepts tool definitions.

For local models, open Server and check **My models** and **Runtime**. See [Server troubleshooting](/docs/server/troubleshooting).

## The local Server is not reachable {#daemon}

Look at **This device** in Providers. When you stopped the Server while **Start Server automatically** is off, the row says "Server stopped", and **Start** starts it. When the Server cannot start, or stops five times within ten minutes, the row says "Server stopped" with the reason; inspect the Server log and use **Retry** after addressing the cause.

If it reports that port **7283** is held by another program, identify that program before restarting Hearthscale. Only one local Server can own the port.

## An app cannot use a tool

Check these in order:

1. The app that offers the tool is enabled. For a headless app, it is also switched on for your app under **Headless apps** on your app's settings page.
2. The connector is connected and its tools are accepted.
3. The connector is attached to the app.
4. The connector is switched on for the app, in the composer's **+** menu or on the app's settings page.
5. At **Supervised**, you allowed the call when it asked.

An Auto review refusal includes a reason. Address that reason before changing permission levels.

## A file cannot be read

Check the attachment and the folder access shown in Permissions. A file outside the folders you gave the app asks for your approval at **Supervised**, **Auto** reviews the read before it runs, and **Full access** reads it without a question. Folders that hold credentials or a browser profile stay closed at every level except **Bypass all permissions**. If the file format cannot be read, try exporting to a supported format and attach that copy.

## A task an app ran on its own did not finish

Open the conversation the task started, in the app it ran in, and read where it stopped. In Schedules, a run's row opens its conversation. Check the computer was awake, the app was enabled, the model was reachable, and any required connector was signed in.

## Find the data folder {#data}

| Operating system | Platform data                                        |
| ---------------- | ---------------------------------------------------- |
| Windows          | `%LOCALAPPDATA%\Hearthscale\platform`                |
| macOS            | `~/Library/Application Support/Hearthscale/platform` |
| Linux            | `~/.local/share/hearthscale/platform`                |

Linux uses **$XDG_DATA_HOME/hearthscale/platform** when XDG_DATA_HOME is set. A development instance may use a separate data root.

The **skills** folder holds your skills, and the **prompt** folder the instructions every agent reads ([Conversations and projects](/docs/app/use/conversations#projects)). Daily platform logs live under **logs**, grouped by month. Beside **platform**, the **inference** folder holds Server data, the **desktop** folder the desktop app's own files, and the **shared** folder your themes, fonts, icon sets, keybindings and appearance.

Keep runtime data outside folders synchronized by Dropbox, OneDrive or similar services. Do not delete the data directory as a first troubleshooting step: it contains your conversations and app state.

## Find the logs {#logs}

The platform log is under **platform/logs/YYYY-MM/YYYY-MM-DD.log**. The Server log is under **inference/logs/hearthd.log**.

Before sharing an error report, review the excerpt for private paths, identifiers and any other details you do not want to disclose.
