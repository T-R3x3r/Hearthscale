---
title: Work with files
description: Give an agent your files and folders, send pictures, open what it made, and browse your folders in the Files app.
---

Attach a file when you want the agent to read or change it. Give the conversation a folder when the task needs several files, such as a project or a repository.

## Attach files {#attach}

Choose **+ → Files…** in the composer, drop files anywhere on the conversation, or paste them. Then say what to do with them and send the message.

> Compare these two proposals. Summarize the differences in scope and list the questions I should ask before choosing one.

Attaching a file gives the agent the original file on your computer, including permission to read and change it. If the file is outside the conversation's writable folders, Hearthscale grants access to that file only. Choosing the file gives permission, so you won't be asked again.

Pictures and audio are sent as copies. A model receives a picture's pixels or a description of it; audio is transcribed from the copy.

- A folder you drop is not attached. To give the conversation a folder, use **+ → A folder** instead.
- Some programs let you drag only an item's contents, with no file on your computer. Such an item is attached only when it is a picture or a sound. If not, the composer says why it was refused.

Attachments wait above your text until you send them. Pictures show as tiles, which you can click to see full size. Other files show their name and size. To remove one, click its **×**.

Attachments added before the first message stay with the draft, including after a restart. Pictures and audio without a file on your computer, such as pasted content, cannot be restored after a restart.

:::figure{caption="The composer's attach menu: files, a folder with its access, and the connectors of this app."}
![The attach menu open above the composer, showing Files…, A folder with Read only… and Read and write…, and Manage connectors.](/docs/images/attach-menu-light.jpg)
:::

## Give the conversation a folder {#folders}

1. Choose **+ → A folder**.
2. Choose **Read only…** or **Read and write…**.
3. Select the folder.

The conversation gets that access to everything in the folder, which appears as a chip above your text. In a new conversation, access takes effect when you send the first message.

You can see and remove folder access in [Settings → Permissions](/docs/app/settings/permissions#access).

To refer to a file the agent can already access, type **@** in the composer ([Mention a file, folder or app item with @](/docs/app/use/composer#mention)).

## Pictures and sounds {#pictures}

Attach a picture and say what you want to know about it. A model that can read pictures gets the picture itself. Otherwise, the picture model on this computer describes the picture for it. Click **Read by** followed by the picture model's name under the attachment to read the description. If no description could be made, the tile says why, for example "Not read: this computer has no picture model".

When the details of a picture matter for the task, choose a model that can read pictures.

Pictures an agent makes show in the conversation in a frame of their final size. Hover over a picture for **Save**, **Copy the picture** and **Open in the system app**. Audio appears in a small player with **Save**. A transcript of a recording shows its words in a card with **Save**.

### View a picture full size {#lightbox}

Click a picture to open it over the window, fitted to the available space. This view, called the lightbox, shows the picture's name and position, such as "(2 of 5)":

- **Arrow Left** and **Arrow Right**, or the buttons at the edges, step through the pictures of that message or reply.
- Click the picture to zoom to twice the size where you clicked, and click again to fit it. The mouse wheel zooms around the pointer, up to eight times. Drag to move a zoomed picture.
- **+**, **-** and **0** zoom in, zoom out and fit.
- **Save** and **Open in the system app** are at the top right, next to **Close**. **Escape** closes the picture.

For a picture you sent, the lightbox also shows the picture model's description. **Read the picture again** generates another description.

:::figure{caption="A picture you sent, in the lightbox: its name, what the picture model read, and the buttons to save, open and close it."}
![A drawing of a balcony with pots of tomatoes, basil and lettuce shown large over the Hearthscale window, with its name balcony.png under it, what the picture model read and Read the picture again, and Save, Open in the system app and Close at the top right.](/docs/images/lightbox-light.jpg)
:::

## Open the files an agent changed {#output}

When a reply changed files, the transcript lists them, for example under "Changed 2 files". For files in a Git repository, it also shows the number of lines added and removed.

Choose a file to open it:

- A change in a Git repository opens in the [Diff app](/docs/app/use/coding#diff).
- Any other file opens in the [Files app](#files-app), with the file selected and its preview shown.

Opening the file grants the app read access to its repository or folder. Revoke this access in [Settings → Permissions](/docs/app/settings/permissions). If no app handles the task, or more than one app handles it, Hearthscale uses the options in [Open a file](#open). Hover over a file to see its destination, such as **Open the change in Diff** or **Open in Files**.

> Save the summary as meeting-summary.md, then list any decisions that still need an owner.

A preview does not mean that every model can read that file format. When a file cannot be read, the reason in the transcript helps you choose another format or another reader.

## Open a file {#open}

Hover over an attached file and choose **Open**. An app that supports the file type opens it in a tab beside the conversation. If no app supports it, documents, pictures, audio and video open in the default program on your system. Programs, scripts and web pages cannot open through this system option.

Below **Bypass all permissions**, no app opens a file inside a folder that holds credentials or a browser profile. The system option never opens these files, at any permission level.

If several apps can open the file type, a menu offers:

- **Open in** and an app's name, for each app that supports the file type;
- **Open in the system app**, for a document, a picture, a sound or a video.

To save a default, turn on **Always use this app for** followed by the file type, such as **Always use this app for .pdf files**, then choose an app. Files of that type will open there directly from conversations and apps. Change or clear the choice in [Settings → General](/docs/app/settings#files). Removing or disabling that app clears the default, so the menu appears again.

A link in a reply that starts with `hearthscale:` opens what it names inside Hearthscale, such as an app's page. A web link opens in your [browser app](/docs/app/use/browser#links).

## Browse folders in the Files app {#files-app}

The **Files** app shows a folder's contents on the right and a preview of the selected file on the left. On first use, click **Choose a folder** to grant Files read access to that folder and its contents only. Use the same button to choose another folder.

:::figure{caption="The Files app beside Ash. Add to chat put garden-plan.md above Ash's composer."}
![Hearthscale with an Ash conversation in the left tile and the Files app in the right tile, showing garden-plan.md formatted, the files of the Balcony garden folder, the path with the Add to chat, Open and Choose a folder buttons, and the chip garden-plan.md above Ash's composer.](/docs/images/files-app-light.jpg)
:::

- Click a folder to open it, and a file to preview it. **Filter files…** shows only the names that match what you type.
- Use the path at the top to navigate: click a folder name, or click next to the names to enter a path and press **Enter**. The back and forward buttons of your mouse step through the folders you opened.
- The buttons at the top right are **Add to chat**, **Open** and **Choose a folder**. Hover over a button to see its name.
- **Add to chat** adds the displayed file as a chip above the composer beside it. It goes with your next message ([What apps add to your message](/docs/app/use/composer#app-context)). Right-click a file in the list for the same action.
- **Open** opens the file the same way as **Open** in a conversation.

| File                                            | Preview                                                          |
| ----------------------------------------------- | ---------------------------------------------------------------- |
| PDF                                             | Every page, one under the other.                                 |
| Pictures, including SVG                         | The picture.                                                     |
| Sound and video, such as MP3, WAV, MP4 and WebM | A player.                                                        |
| Web pages (HTML)                                | The page, with no scripts and no forms.                          |
| Markdown                                        | Formatted like a reply, with diagrams and charts drawn.          |
| CSV                                             | A table, with the first row as its header.                       |
| Mermaid diagrams (`.mmd`, `.mermaid`)           | The diagram.                                                     |
| Vega-Lite charts (`.vega-lite`)                 | The chart.                                                       |
| Other text                                      | Plain text. Long files show only their first part.               |
| Anything else                                   | Its kind and size, such as "Word document, 48 KB", and **Open**. |

Previews display files without running their scripts. Below **Bypass all permissions**, Files refuses to open folders that hold credentials or browser profiles and explains why.

For changes to a repository, continue with [Work with code](/docs/app/use/coding).
