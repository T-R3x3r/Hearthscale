---
title: Set up Hearthscale Server
description: Open the dashboard, download a model and connect an application.
---

Use Server on the computer that will do the model computation. It needs enough disk space for the downloads and enough memory to run the model you choose.

## Open or install Server

::::tabs
:::tab{title="With the desktop app"}
Open Hearthscale and click **Server** in the title bar. **Settings → General → Start Server automatically** is on by default: Hearthscale starts its bundled Server and restarts it after shutdown. With this setting off, the Server window still opens; choose **Start Server** at the bottom left. Hearthscale can also attach to an independently running Server.
:::
:::tab{title="Server on its own"}
Choose **Hearthscale Server** on the [download page](/download). Download a build offered for your operating system, run the installer and open Server.

Follow the download page's availability labels.
:::
:::tab{title="No screen"}
A server with no desktop takes one command, and `hearthd` drives it from a terminal: see [Command-line tools](/docs/cli).
:::
::::

## Run your first model

::::steps
:::step

### Check the runtime

Open **Runtime**. Confirm that a compatible language runtime is active. Choose **Check for updates** to discover available builds. If the build you want is absent, choose **Install**, wait for it to finish, then **Use this build**.
:::
:::step

### Download a model

Open **Explore**, choose a model and inspect its download options. Select a file that fits your available storage and memory. See [Download a model](/docs/server/models/download).
:::
:::step

### Load the model

Open **My models**. Once the download is complete, choose **Load** on a chat model. Open **Loaded** to see its status.
:::
:::step

### Connect an app

In Hearthscale, choose that model from a conversation's model picker. For another application on this computer, use the endpoint and bearer token from [Local API](/docs/server/local-api).
:::
::::

## Keep the Server available

When the desktop app starts and owns a Server, quitting the desktop app also stops that Server. A Server started independently has its own lifetime.

**Shutdown server** stops inference and keeps the dashboard open. The bottom-left action becomes **Start Server**. To keep an owned Server shut down, turn off **Start Server automatically** in the desktop's General settings. This does not stop a Server that is already running.

Closing the dashboard only hides it. The standalone tray's **Quit Hearthscale Server** exits that application. A computer that is asleep cannot answer requests.

## Sign-in is optional for local use

Applications on this computer can use the local Server without a Hearthscale account. Link an account when you want to select it from another computer's device list.
