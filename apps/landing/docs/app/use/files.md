---
title: Work with files
description: Give an agent your files and folders, send pictures, open what it made, and browse your folders in the Files app.
---

Attach a file to let an agent work on it. Give the conversation a folder for
a task involving several files or a repository.

## Attach files {#attach}

Choose **+ → Files…**, drop files onto the conversation, or paste them. Add
your instructions and send. **×** removes a pending attachment.

Attaching a file grants access to read and change the original, even outside
the conversation's writable folders. Pictures and audio are sent as copies.
For folders, use **+ → A folder** instead of dragging.

Attachments stay with the draft across restarts, except pictures and audio
without a file on your device. Dragged contents with no file are accepted
only for pictures and sound.

:::figure{caption="The composer's attach menu: files, a folder with its access, and the connectors of this app."}
![The attach menu open above the composer, showing Files…, A folder with Read only… and Read and write…, and Manage connectors.](/docs/images/attach-menu-light.jpg)
:::

## Give the conversation a folder {#folders}

1. Choose **+ → A folder**.
2. Choose **Read only…** or **Read and write…**.
3. Select the folder.

Access covers the folder's contents for the rest of the conversation, and
the folder shows above your text. It starts immediately, or with the first
message in a new conversation.

Use [**@**](/docs/app/use/composer#mention) to refer to a file already accessible.

## Pictures and sounds {#pictures}

A vision model receives the attached picture. Other models receive a
description from this device's picture model. **Read by** below the
attachment opens the description; a failure explains why none was made.
Choose a vision model when image detail matters.

Generated pictures offer **Save**, **Copy the picture** and **Open** on
hover. **Open** works as for an attachment: see [Open a file](#open). Audio
appears in a player; audio and transcripts have **Save** buttons.

### View a picture full size {#lightbox}

Click a picture to enlarge it. Use left and right arrows to browse pictures,
the mouse wheel to zoom and dragging to pan. **+**, **-** and **0** zoom in,
out and fit. **Escape** closes it.

For an attached picture, **Read the picture again** makes a fresh description.

:::figure{caption="A picture you sent, in the lightbox: its name, what the picture model read, and the buttons to save, open and close it."}
![A drawing of a balcony with pots of tomatoes, basil and lettuce shown large over the Hearthscale window, with its name balcony.png under it, what the picture model read and Read the picture again, and Save, Open and Close at the top right.](/docs/images/lightbox-light.jpg)
:::

## Open the files an agent changed {#output}

Click a file under **Changed files** in the transcript. Git changes open in
[Diff](/docs/app/use/coding#diff); other files open in Files. Opening grants
the app read access to the repository or folder, which you can revoke in
Permissions. If several apps support it, choose one from the menu.

A preview does not guarantee that the model can read the format. Check the
transcript's reason if reading fails.

## Open the sources of an answer {#sources}

When an agent read your files for an answer, **Sources** under the answer
lists each file it read, with a chip for each page it read. A file that a
[search](/docs/app/settings/file-search) gave whole counts as read. A file
that the agent made or changed in the same turn is not listed. Click a page,
or the name of the file, to open the file in Files beside the conversation,
at that page or at the first page listed. Opening grants Files read access
to the file's folder, which you can revoke in Permissions. Without Files, the file opens as in [Open a file](#open).

An agent reads PDF, Word, Excel and PowerPoint files page by page. A PNG,
JPEG, GIF or WebP picture of up to 10 MB reaches the model as a picture, or
as a description for a model without vision.

## Open a file {#open}

Hover over an attachment or a file an agent made and choose **Open**. A
supporting app opens it in a tab and keeps a copy of it; otherwise documents,
pictures, audio and video can open in your system's default program. This
system option cannot open programs, scripts or web pages.

When several apps support a type, **Always use this app for** saves your
choice. Change it in [Settings → General](/docs/app/settings#files).
Disabling or removing that app clears the choice.

An app can also give a file to another app to open, after you
click in it. The other app may read that one file only while the first app
still has access to it. A file from the first app's own data becomes a copy
that the other app keeps.

Below **Bypass all permissions**, apps refuse files in credential or
browser-profile folders. The system option refuses them at every level.

`hearthscale:` links open inside Hearthscale. Web links open in your
[browser app](/docs/app/use/browser#links).

## Browse folders in the Files app {#files-app}

Choose **Choose a folder** to grant Files read access. Its contents appear
on the right and the selected file's preview on the left.

:::figure{caption="The Files app beside Ash. Add to chat put garden-plan.md above Ash's composer."}
![Hearthscale with an Ash conversation in the left tile and the Files app in the right tile, showing garden-plan.md formatted, the files of the Balcony garden folder, the path with the Add to chat, Open and Choose a folder buttons, and the chip garden-plan.md above Ash's composer.](/docs/images/files-app-light.jpg)
:::

- Click folders to navigate and files to preview. **Filter files…** narrows
  the list by name.
- Click a folder in the path, or enter a path and press **Enter**.
- **Add to chat** puts the displayed file in the next message's context.
- **Open** uses the same app choices as an attachment.

Files previews PDFs, pictures, audio, video, Markdown, CSV, Mermaid diagrams,
Vega-Lite charts and plain text. HTML previews run no scripts or forms.
Unsupported formats show their kind, size and an **Open** button; long text
files show only their first part.

Below **Bypass all permissions**, Files refuses credential and browser-profile
folders. For repository changes, see [Use Ash as a coding agent](/docs/app/use/coding).
