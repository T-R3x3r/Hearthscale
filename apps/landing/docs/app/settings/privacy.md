---
title: Where your data goes
description: See where models, tools and the Marketplace send data, what usage data Hearthscale shares, and how to turn it off.
---

Where your data goes depends on the model and the tools you use. A local model does its work on this computer. A browsing task or a connector can still send data elsewhere.

## What a model receives {#models}

| Model source                       | Where the model receives your input                                  |
| ---------------------------------- | -------------------------------------------------------------------- |
| This computer's Hearthscale Server | On this computer.                                                    |
| Another Hearthscale Server         | On the computer that serves the model, over an encrypted connection. |
| An external provider               | At the provider address you set up.                                  |
| Another local runtime              | At the runtime's address you set up.                                 |

The input can include the conversation so far, attached files, tool results and the instructions the task needs.

## What tools and connectors send {#tools-and-connectors}

A browser visits websites. A connector sends requests to the service or the local program it connects to. Where they send data does not depend on where the model runs.

To see which apps can use them, check [connectors](/docs/app/extend/connectors) and [permissions](/docs/app/settings/permissions).

## Where conversations and files are kept {#conversations-and-files}

The platform stores conversations and app data in a local data folder. Files an app writes stay in the workspace or the folder you gave it access to.

Archiving a conversation hides it from the app's list of conversations. It does not delete it. Deleting a conversation does not undo an email sent, an action completed on a website, or a file edited outside the conversation's stored history.

## Accounts and Server sharing

A computer signed in to your account uses the models of every Server on that account. There is nothing more to approve. A computer that is not on your account connects only after you allow it on the Server. Serving a model does not give that computer access to the Server's files, commands or credentials.

While a computer is signed in, the desktop app and the Server on it each get the list of your computers from hearthscale.com. For each one, hearthscale.com keeps its name, whether it is the desktop app or a Server, its public key, which two programs run on the same computer, and when its link ends. It records nothing about when your computers are used or online. Your computers tell one another directly over iroh whether they are online and which models a Server has. This never goes through hearthscale.com.

While the Server runs, it announces the computer's name and the Server's endpoint id on every local network the computer is on, so the desktop app on another computer there finds it. The desktop app announces nothing until you turn on **Let paired computers control this computer** in [Permissions](/docs/app/settings/permissions#paired); while that is on, it announces an endpoint id on the local network. The Server, and the desktop app while that switch is on, also keep a connection to a public relay and publish their endpoint id with the relay's address to a public DNS service, so a computer elsewhere reaches them. The relay and the DNS service are run by n0, the maker of iroh, the network library Hearthscale uses. Neither receives the computer's name.

## Downloads and updates

Downloading an app update, a runtime or a model connects to the host it comes from. Searching for models on the Server's **Explore** page connects to Hugging Face. When Hearthscale shows a model from Hugging Face, it loads the publisher's picture from huggingface.co.

## What the Server asks about models {#recommended-models}

To recommend models that run on your computer, the Server asks hearthscale.com when it starts for the first time, once a day after that, and when your hardware changes. The question holds your system memory, your graphics memory, whether the two are shared, and which runtimes the Server has. It holds no account and no identifier. hearthscale.com stores nothing of it.

## What the Marketplace connects to {#the-marketplace}

Opening the Marketplace downloads the catalogue from hearthscale.com. While you have packages installed from it, Hearthscale also checks the catalogue when it starts and every six hours after that. These requests can include the cached catalogue version to avoid downloading it again.

A listing's images and README load from GitHub. Installing an app, a connector or a theme downloads the publisher's release from GitHub. These requests go to GitHub, not to hearthscale.com.

## Usage data {#share-reports}

Hearthscale and the Server send usage data: which features you use, how models run, and what hardware they run on. It goes to hearthscale.com, which passes it on to PostHog. Sharing is on from the first start until you turn off **Share usage data**. The switch is in these places:

- The first-run steps and **Settings → Privacy**. This switch also sets the Server on this computer.
- The **Privacy** page of the Server window. It sets only that Server.
- `hearthd telemetry off` on a computer with no screen. It also sets only that Server.

A Server on another computer has a separate switch.

Turning the switch off deletes the events that wait to be sent and stops sending. Nothing is recorded while it is off, so turning it on again starts from that moment. Your choice stays across restarts and updates.

The switch does not cover your account. hearthscale.com records when you create an account, sign in or link a computer, as the [privacy policy](/legal/privacy) describes.

### What the app sends {#app-events}

Each event is one of a fixed list, and hearthscale.com refuses anything else. Hearthscale sends:

- when it is installed, started and updated, with the versions
- every hour, how long it ran and how long its window was in front
- which first-run steps you completed or skipped
- when it is linked to your account or unlinked from it
- which apps you open, and whether you opened them from the rail, a tab or the launcher
- which packages you install, remove, turn on or turn off, with their Marketplace id, kind, version and where they came from; a package the Marketplace does not list is sent without its id or version
- when a conversation starts and when a message is sent, with the app and whether the model ran on this computer, on another computer or at a provider
- your answers to approval requests, with the permission level
- each tab you open, with its kind, and each tile you split
- which settings you change, with the new value only for a switch or a choice

Each event also carries the app's version, your operating system and its version, and your processor's architecture.

### What the Server sends {#server-events}

The Server sends:

- when it is installed, started and updated, with the versions
- at each start, its processor model and thread count, its memory in whole gigabytes, and each graphics device with its memory and driver version
- each model download and load when it ends: the model, its format, quantization and size, the runtime build, the context and memory it took and how much of it ran on graphics devices, how long it took, and whether it succeeded, with the kind of error when it failed
- every hour, for each model: the number of requests and tokens, the median reading and writing speeds, and whether the requests came from this computer or another one
- when a runtime fails, with its build and the kind of error

Each event also carries the Server's version, the operating system and its version, and the processor's architecture.

### Identifiers {#identifiers}

Each event carries a random ID made at the first start: one for Hearthscale on this computer, and one for each Server. The Server's events also carry the ID of Hearthscale on the same computer, and a message answered by a Hearthscale Server carries that Server's ID. While a computer is linked to your account, its events also carry your account's usage ID. This is a random ID that hearthscale.com keeps for your account, not the account's own ID. Events never carry your name or email address. hearthscale.com adds the country the request came from and stores no IP address.

Usage data never contains your conversations, prompts, answers, files or file names, passwords, keys or tokens, or anything you type. Hearthscale and the Server record no screen and no replay.

### Weekly performance reports {#weekly-reports}

While sharing is on, the Server also sends one performance report to hearthscale.com for each week in which a model ran. Reports stay with Hearthscale and do not go to PostHog. A week runs from Monday to Monday in UTC. Hearthscale uses the reports to learn which models run well on which hardware, so it can recommend better models for each computer.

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
  - for image, video, music, speech and transcription jobs, how many ran, how many failed and the median time they took
- A random number that identifies the report.

Usage events and reports name a recommended model, a model from Hugging Face or one from a GitHub release by that public source. A model you imported from your disk is named only `custom`, because a file name can be personal. A report never contains your conversations, prompts, answers, files or file names, your account, a device ID or your computer's name.

### See what is sent {#see-what-is-sent}

**See what is sent** beside the switch shows the data exactly as it leaves. In **Settings → Privacy** it has a tab for **Hearthscale** and one for **Server**; the Server window's **Privacy** page shows only the Server.

- **Waiting to be sent** lists the events in the order they will leave.
- **Sent** lists the last 200 events sent, newest first.
- On the Server's tab, **Next weekly report** shows the report the Server sends next, in words. Each **Sent weekly report** below it shows one of the last 26 reports this computer sent. **Show the details** shows a report exactly as it is sent.

While a sender's switch is off, the dialog shows **Sharing is off.** in place of its lists.

On a computer with no screen, `hearthd telemetry` prints whether the Server shares usage data and the Server's ID. While sharing is on, it also prints the events not sent yet and the next weekly report. `hearthd telemetry sent` prints the sent events and reports as JSON.

### Deleting your data {#deleting-your-data}

Turning off **Share usage data** deletes the events that wait to be sent.

When you delete your account on hearthscale.com, its usage ID is deleted with it. The usage data already sent then has nothing that links it to you, and it stays only as anonymous statistics.

hearthscale.com keeps nothing in your browser for analytics, so there is nothing to delete there. To object to the website's analytics, write to the address in the [privacy policy](/legal/privacy), or turn on Do Not Track or Global Privacy Control in your browser: the website then does not record your visits.

The [privacy policy](/legal/privacy) covers the website and the service, including where usage data is kept and for how long. This page describes what the product does.
