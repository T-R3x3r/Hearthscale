---
title: Where your data goes
description: Understand local models, remote inference and connected tools.
---

Where data goes depends on the model and tools you use. Choosing a local model keeps that model's inference on this computer; a browsing task or connector can still send data elsewhere.

## Models

| Model source                       | Where the model receives its input                              |
| ---------------------------------- | --------------------------------------------------------------- |
| This computer's Hearthscale Server | On this computer.                                               |
| Another Hearthscale Server         | On the computer serving that model, over the paired connection. |
| An external provider               | At the configured provider endpoint.                            |
| Another local runtime              | At that runtime's configured address.                           |

Model input can include conversation history, attached material, tool results and instructions needed for the task.

## Tools and connectors

A browser visits websites. A connector sends requests to the service or local process it connects to. Their data handling is separate from the model's location.

Check [connector attachments](/docs/app/extend/connectors) and [permissions](/docs/app/settings/permissions) to see which apps can use them.

## Conversations and files

The platform stores conversations and app state in its local data directory. Files an app writes remain in the workspace or folder it was given access to.

Archiving a conversation hides it from its app's list of conversations. It does not delete it. Deleting a conversation does not undo an email sent, a website action completed, or a file edited outside its stored history.

## Accounts and Server sharing

Account linking helps your devices find one another. The Server still approves a new requesting computer. Serving a model does not expose the Server's filesystem, commands or credentials to that requester.

## Downloads and updates

Fetching an app update, runtime or model connects to its download host. Searching models in Server's Explore connects to Hugging Face. When Hearthscale shows a model from Hugging Face, it loads the picture of its publisher from huggingface.co.

## The Marketplace

Opening Marketplace fetches its catalogue from hearthscale.com. While you have packages installed from it, Hearthscale also checks it when it starts and every six hours after that. Requests can identify the cached catalogue version to avoid downloading it again.

Listing images and READMEs load from GitHub. Installing an app, a connector or a theme downloads the publisher's GitHub release. GitHub receives those requests separately from Hearthscale.

## Performance reports {#share-reports}

Performance reports are off until you turn them on. You find the switch, **Share performance reports**, in the first-run steps, under **Settings → Privacy**, and on the **Privacy** page of the Server window. On a computer with no screen, run `hearthd reports on`. Each switch belongs to the Server on its own computer.

While sharing is on, the Server sends one report to hearthscale.com for each week, Monday to Monday in UTC, in which a model ran. Hearthscale uses the reports to learn which models run well on which hardware, so it can recommend better models for each computer.

A report holds:

- Your graphics devices with their memory, driver version and whether they share memory with the processor, your processor's model, architecture and thread count, your memory in whole gigabytes, and your operating system and its version.
- The Server's version, and the runtime build each model ran with.
- For each model that ran that week: which model it is, its format, quantization, size and parameter count; how many loads succeeded and failed, with the median load time, context and memory; the median reading and writing speed; and for image, music, speech and transcription jobs, how many ran, how many failed and the median time they took.
- A random number that tells one report from another.

A model from the catalogue, from Hugging Face or from a GitHub release is named by that public source. A model you imported from your disk is named only `custom`, because a file name can be personal. A report never holds your conversations, prompts, answers, files or file names, your account, a device ID or your computer's name.

**Read** beside **Next report** shows the report in words, and **Show the details** under it shows it exactly as it will be sent. **Read** beside **Sent reports** shows the last 26 reports this computer sent, in the same way. `hearthd reports` and `hearthd reports sent` print the same. Turning sharing off stops the next report; turning it on again starts from that moment.

See the [privacy policy](/legal/privacy) for the website and service's policy. This guide describes product behavior.
