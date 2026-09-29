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

Archiving a conversation hides it from the sidebar. It does not delete it. Deleting a conversation does not undo an email sent, a website action completed, or a file edited outside its stored history.

## Accounts and Server sharing

Account linking helps your devices find one another. The Server still approves a new requesting computer. Serving a model does not expose the Server's filesystem, commands or credentials to that requester.

## Downloads and updates

Fetching an app update, runtime or model connects to its download host. Searching models in Server's Explore connects to Hugging Face. When Hearthscale shows a model from Hugging Face, it loads the picture of its publisher from huggingface.co.

## The Marketplace

Opening Marketplace fetches its catalogue from hearthscale.com. While you have extensions installed from it, Hearthscale also checks it when it starts and every six hours after that. Requests can identify the cached catalogue version to avoid downloading it again.

Listing images and READMEs load from GitHub. Installing an app, plugin or theme downloads the publisher's GitHub release. GitHub receives those requests separately from Hearthscale.

See the [privacy policy](/legal/privacy) for the website and service's policy. This guide describes product behavior.
