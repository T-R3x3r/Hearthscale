---
title: Where your data goes
description: See where models, tools and the Marketplace send data, and choose whether to share performance reports.
---

Where your data goes depends on the model and the tools you use. A local model does its work on this computer. A browsing task or a connector can still send data elsewhere.

## What a model receives {#models}

| Model source                       | Where the model receives your input                                |
| ---------------------------------- | ------------------------------------------------------------------ |
| This computer's Hearthscale Server | On this computer.                                                  |
| Another Hearthscale Server         | On the computer that serves the model, over the paired connection. |
| An external provider               | At the provider address you set up.                                |
| Another local runtime              | At the runtime's address you set up.                               |

The input can include the conversation so far, attached files, tool results and the instructions the task needs.

## What tools and connectors send {#tools-and-connectors}

A browser visits websites. A connector sends requests to the service or the local program it connects to. Where they send data does not depend on where the model runs.

To see which apps can use them, check [connectors](/docs/app/extend/connectors) and [permissions](/docs/app/settings/permissions).

## Where conversations and files are kept {#conversations-and-files}

The platform stores conversations and app data in its local data folder. Files an app writes stay in the workspace or the folder you gave it access to.

Archiving a conversation hides it from the app's list of conversations. It does not delete it. Deleting a conversation does not undo an email sent, an action completed on a website, or a file edited outside the conversation's stored history.

## Accounts and Server sharing

Linking your account helps your computers find one another. The Server still approves each new computer that asks to connect. Serving a model does not give that computer access to the Server's files, commands or credentials.

## Downloads and updates

Downloading an app update, a runtime or a model connects to the host it comes from. Searching for models on the Server's **Explore** page connects to Hugging Face. When Hearthscale shows a model from Hugging Face, it loads the publisher's picture from huggingface.co.

## What the Marketplace connects to {#the-marketplace}

Opening the Marketplace downloads its catalogue from hearthscale.com. While you have packages installed from it, Hearthscale also checks the catalogue when it starts and every six hours after that. These requests can include the cached catalogue version to avoid downloading it again.

A listing's images and README load from GitHub. Installing an app, a connector or a theme downloads the publisher's release from GitHub. These requests go to GitHub, not to hearthscale.com.

## Performance reports {#share-reports}

Performance reports are off until you turn them on. The switch, **Share performance reports**, is in the first-run steps, in **Settings → Privacy**, and on the **Privacy** page of the Server window. On a computer with no screen, run `hearthd reports on`. Each switch belongs to the Server on its own computer.

While sharing is on, the Server sends one report to hearthscale.com for each week in which a model ran. A week runs from Monday to Monday in UTC. Hearthscale uses the reports to learn which models run well on which hardware, so it can recommend better models for each computer.

Each report contains:

- Your graphics devices, with their memory, driver version and whether they share memory with the processor.
- Your processor's model, architecture and thread count.
- Your memory in whole gigabytes.
- Your operating system and its version.
- The Server's version, and the runtime build each model ran with.
- For each model that ran that week:
  - which model it is, its format, quantization, size and parameter count
  - how many loads succeeded and failed, with the median load time, context and memory
  - the median reading and writing speed
  - for image, music, speech and transcription jobs, how many ran, how many failed and the median time they took
- A random number that identifies the report.

A report names a model from the catalogue, from Hugging Face or from a GitHub release by that public source. A model you imported from your disk is named only `custom`, because a file name can be personal. A report never contains your conversations, prompts, answers, files or file names, your account, a device ID or your computer's name.

**Read** beside **Next report** shows a readable summary of the report. **Show the details** under it shows the report exactly as it will be sent. **Read** beside **Sent reports** shows the last 26 reports this computer sent, in the same way. `hearthd reports` and `hearthd reports sent` print the same.

Turning sharing off stops the next report. When you turn it on again, reports include only activity from that point onwards.

The [privacy policy](/legal/privacy) covers the website and the service. This page describes what the product does.
