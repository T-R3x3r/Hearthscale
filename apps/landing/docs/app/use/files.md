---
title: Work with files
description: Give an agent your files and folders, send pictures, and look at what it made.
---

Attach a file when you want the agent to read or change it. Give the conversation a folder when the task needs several files, such as a project or a repository.

## Attach files {#attach}

Choose **+ → Files…** in the composer, drop files anywhere on the conversation, or paste them. Then say what to do with them and send the message.

> Compare these two proposals. Summarize the differences in scope and list the questions I should ask before choosing one.

An attached file is the real file on your computer, not a copy: the agent reads that file, and it can change it. When the file lies outside the folders the conversation already reaches, Hearthscale gives the conversation that one file to read and write. Choosing the file was your answer, so no request asks you again.

Pictures and sounds are the exception: they go as copies, because a model sees a picture only as its pixels or its description, and a sound is written down from a copy.

- A folder you drop is not attached: give the conversation a folder with **+ → A folder** instead.
- A file dragged from another program as contents only, with no place on your computer, is attached only when it is a picture or a sound. Otherwise the composer says why it was refused.

Attachments wait above your text until you send them: pictures as tiles, which you can click to see full size, and other files with their name and size. Remove one with its **×**. What you attach before the conversation's first message is kept for it, also after a restart, except a picture that has no place on your computer, such as one you pasted.

:::figure{caption="The composer's attach menu: files, a folder with its access, and the connectors of this app."}
![The attach menu open above the composer, showing Files…, A folder with Read only… and Read and write…, a Connectors section with a switch per connector, and Manage connectors.](/docs/images/attach-menu.jpg)
:::

## Work in a folder {#folders}

Choose **+ → A folder**, then **Read only…** or **Read and write…**, and select the folder. From then on the conversation reaches everything in it with that access, and the folder shows as a chip above the text. A folder in a conversation that does not exist yet is given to it with the first message.

You can inspect and remove folder access in [Settings → Permissions](/docs/app/settings/permissions#access).

To point at a file the agent already works with, type **@** in the composer ([Files and folders with @](/docs/app/use/composer#mention)).

## Pictures {#pictures}

Attach a picture and say what you want to know about it. A model that reads pictures gets the picture itself. For a model that does not, the picture model on this computer reads it first and hands the model its description; under the picture's tile, "Read by" and the picture model's name opens what it read. When no description could be made, the tile says why, for example "Not read: this computer has no picture model".

Choose a model that reads pictures when the details of the picture matter for the task.

Pictures an agent makes show in the conversation in a frame of their final size. Hover a picture for **Save**, **Copy the picture** and **Open in the system app**. A sound plays in a small player with **Save**.

### The lightbox {#lightbox}

Click any picture in a conversation to see it over the window, as large as the window allows, with its name and its place, for example "(2 of 5)":

- **Arrow Left** and **Arrow Right**, or the buttons at the edges, step through the pictures of that message or reply.
- Click the picture to zoom to twice the size where you clicked, and click again to fit it. The mouse wheel zooms around the pointer, up to eight times. Drag to move a zoomed picture.
- **+**, **-** and **0** zoom in, zoom out and fit.
- **Save** and **Open in the system app** sit at the top right, beside **Close**. **Escape** closes the picture.

For a picture you sent, the lightbox also shows what the picture model read, and **Read the picture again** makes a new description.

:::figure{caption="A picture in the lightbox, with its place in the set and the buttons to save, open and close it."}
![A picture shown large over the Hearthscale window with the caption "chart.png (2 of 3)", what the picture model read in it and Read the picture again under it, arrows at both edges, and Save, Open in the system app and Close at the top right.](/docs/images/lightbox.jpg)
:::

## See what an agent made {#output}

When a reply changed files, the transcript lists them, for example under "Changed 2 files". For files in a Git repository it also counts the lines each gained and lost, and **Show changes** opens them in the [Diff panel](/docs/app/use/panels#diff).

> Save the summary as meeting-summary.md, then list any decisions that still need an owner.

Open a file in the [Files panel](/docs/app/use/panels#files) to preview it, add it to the conversation, or open it in the program your system uses for it. A preview does not mean every model can read that file format. When a file cannot be read, the reason in the transcript helps you choose another format or another reader.

For changes to a repository, continue with [work with code](/docs/app/use/coding).
