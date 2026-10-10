---
title: Work with files
description: Give an agent your files and folders, send pictures, open what it made, and browse your folders in the Files app.
---

Attach a file when you want the agent to read or change it. Give the conversation a folder when the task needs several files, such as a project or a repository.

## Attach files {#attach}

Choose **+ → Files…** in the composer, drop files anywhere on the conversation, or paste them. Then say what to do with them and send the message.

> Compare these two proposals. Summarize the differences in scope and list the questions I should ask before choosing one.

An attached file is the real file on your computer, not a copy: the agent reads that file, and it can change it. When the file lies outside the folders where the conversation may write, Hearthscale gives the conversation that one file to read and write. Choosing the file was your answer, so no request asks you again.

Pictures and sounds are the exception: they go as copies, because a model sees a picture only as its pixels or its description, and a sound is written down from a copy.

- A folder you drop is not attached: give the conversation a folder with **+ → A folder** instead.
- A file dragged from another program as contents only, with no place on your computer, is attached only when it is a picture or a sound. Otherwise the composer says why it was refused.

Attachments wait above your text until you send them: pictures as tiles, which you can click to see full size, and other files with their name and size. Remove one with its **×**. What you attach before the conversation's first message is kept for it, also after a restart, except a picture or a sound that has no place on your computer, such as one you pasted.

:::figure{caption="The composer's attach menu: files, a folder with its access, and the connectors of this app."}
![The attach menu open above the composer, showing Files…, A folder with Read only… and Read and write…, and Manage connectors.](/docs/images/attach-menu-light.jpg)
:::

## Work in a folder {#folders}

Choose **+ → A folder**, then **Read only…** or **Read and write…**, and select the folder. From then on the conversation reaches everything in it with that access, and the folder shows as a chip above the text. A folder in a conversation that does not exist yet is given to it with the first message.

You can inspect and remove folder access in [Settings → Permissions](/docs/app/settings/permissions#access).

To point at a file the agent already works with, type **@** in the composer ([Files and folders with @](/docs/app/use/composer#mention)).

## Pictures {#pictures}

Attach a picture and say what you want to know about it. A model that reads pictures gets the picture itself. For a model that does not, the picture model on this computer reads it first and hands the model its description; under the picture's tile, "Read by" and the picture model's name opens what it read. When no description could be made, the tile says why, for example "Not read: this computer has no picture model".

Choose a model that reads pictures when the details of the picture matter for the task.

Pictures an agent makes show in the conversation in a frame of their final size. Hover a picture for **Save**, **Copy the picture** and **Open in the system app**. A sound plays in a small player with **Save**, and a transcript of a recording shows its words in a card with **Save**.

### The lightbox {#lightbox}

Click any picture in a conversation to see it over the window, as large as the window allows, with its name and its place, for example "(2 of 5)":

- **Arrow Left** and **Arrow Right**, or the buttons at the edges, step through the pictures of that message or reply.
- Click the picture to zoom to twice the size where you clicked, and click again to fit it. The mouse wheel zooms around the pointer, up to eight times. Drag to move a zoomed picture.
- **+**, **-** and **0** zoom in, zoom out and fit.
- **Save** and **Open in the system app** sit at the top right, beside **Close**. **Escape** closes the picture.

For a picture you sent, the lightbox also shows what the picture model read, and **Read the picture again** makes a new description.

:::figure{caption="A picture you sent, in the lightbox: its name, what the picture model read, and the buttons to save, open and close it."}
![A drawing of a balcony with pots of tomatoes, basil and lettuce shown large over the Hearthscale window, with its name balcony.png under it, what the picture model read and Read the picture again, and Save, Open in the system app and Close at the top right.](/docs/images/lightbox-light.jpg)
:::

## See what an agent made {#output}

When a reply changed files, the transcript lists them, for example under "Changed 2 files". For files in a Git repository it also counts the lines each gained and lost. Choose a file to open it: a change in a Git repository opens in the [Diff app](/docs/app/use/coding#diff), and any other file opens in the [Files app](#files-app) with the file selected and its preview shown. The app may then read that repository or that folder, and you can take this back in [Settings → Permissions](/docs/app/settings/permissions). Without such an app, or with two apps that both show changes or both show files, the file opens as below. Point at a file to see where it opens, such as "Open the change in Diff" or "Open in Files".

> Save the summary as meeting-summary.md, then list any decisions that still need an owner.

A preview does not mean every model can read that file format. When a file cannot be read, the reason in the transcript helps you choose another format or another reader.

## Open a file {#open}

Point at a file you sent in a conversation and choose **Open**. The file opens in the app that opens its kind, in a tab beside the conversation. When none does, a document, a picture, a sound or a video opens in the program your system uses for it. Hearthscale never hands a program, a script or a web page to your system that way. Below **Bypass all permissions**, no app opens a file inside a folder that holds credentials or a browser profile, and the program your system uses for it never opens one, at any level.

When a kind has more than one place to open, a menu asks where: **Open in** and an app's name for each of your apps that opens it, and **Open in the system app** for a document, a picture, a sound or a video. To stop the question for that kind, turn on **Always use this app for** and the kind, such as **Always use this app for .pdf files**, then choose. From then on, files of that kind open there at once, from a conversation and from an app. Change or clear the choice in [Settings → General](/docs/app/settings#files). When you remove or turn off that app, the choice goes, and the menu asks again.

A link in a reply that starts with `hearthscale:` opens what it names inside Hearthscale, such as an app's page; a web link opens in your [browser app](/docs/app/use/browser#links).

## The Files app {#files-app}

The **Files** app shows your folders in a tab: the folder's contents on the right, and a preview of the file you pick on the left. The first time, choose **Choose a folder**. Files may then read that folder and everything in it, and nothing else; choose another folder the same way.

:::figure{caption="The Files app beside Ash. Add to chat put garden-plan.md above Ash's composer."}
![Hearthscale with an Ash conversation in the left tile and the Files app in the right tile, showing garden-plan.md formatted, the files of the Balcony garden folder, the path with the Add to chat, Open and Choose a folder buttons, and the chip garden-plan.md above Ash's composer.](/docs/images/files-app-light.jpg)
:::

- Click a folder to open it and a file to preview it. **Filter files…** narrows the list to the names you type.
- The path at the top leads back up: click a folder in it to go there, or click beside the names to type a path and press **Enter**. The back and forward buttons of your mouse step through the folders you opened.
- The buttons at the top right are **Add to chat**, **Open** and **Choose a folder**; point at one for its name.
- **Add to chat** hands the file on screen to the conversation beside it as a chip above the composer, and it goes with your next message ([Context from apps](/docs/app/use/composer#app-context)). Right-click a file in the list for the same action.
- **Open** opens the file the same way as **Open** in a conversation.

| File                                            | Preview                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| PDF                                             | Every page, one under the other.                                 |
| Pictures, including SVG                         | The picture.                                                     |
| Sound and video, such as MP3, WAV, MP4 and WebM | A player.                                                        |
| Web pages (HTML)                                | The page, with no scripts and no forms.                          |
| Markdown                                        | Formatted, as a reply is, with diagrams and charts drawn.        |
| CSV                                             | A table, with the first row as its header.                       |
| Mermaid diagrams (`.mmd`, `.mermaid`)           | The diagram.                                                     |
| Vega-Lite charts (`.vega-lite`)                 | The chart.                                                       |
| Other text                                      | The text as written. Of a long file, only its first part.        |
| Anything else                                   | Its kind and size, such as "Word document, 48 KB", and **Open**. |

A preview only shows the file: nothing in it runs. Below **Bypass all permissions**, Files never opens a folder that holds credentials or a browser profile, and says so where you try.

For changes to a repository, continue with [work with code](/docs/app/use/coding).
