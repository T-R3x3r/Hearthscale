---
title: The right panel
description: Keep files, a browser, a diff and a terminal beside your conversation.
---

The right panel opens beside a conversation and holds tabs: files, web pages, a diff, terminals, and the panels apps offer. The app decides which panels it offers. Each conversation keeps its own panel, with its tabs, the tab in front and its width, also after you restart Hearthscale.

## Open the panel {#dock}

Click **Toggle panel**, the button at the right end of the header, or press **Ctrl+.**. With no tab in front, the panel shows its launcher: the panels this app offers, with their shortcuts. Panels from plugins attached to the app follow under **From other apps**. An app that offers no panel shows no toggle.

:::figure{caption="The launcher lists the panels this app offers, and the panels of the plugins attached to it."}
![The right panel's launcher beside an Ash conversation, with Browser, Files, Diff and Terminal and their shortcuts, and a panel under From other apps.](/docs/images/panel-launcher.jpg)
:::

## Tabs {#tabs}

Click **+** in the tab strip to open the launcher again for another tab, and a tab's **×** to close it. Drag the panel's left edge to make it wider or narrower, and click the expand button at the right of the strip to give it the whole window. When the window is too narrow for both, the panel lies over the conversation.

Tabs last: when you come back to a conversation, even after a restart, its tabs are where you left them. A terminal tab joins its running shell again while Hearthscale runs, and starts a new shell in the same folder after a restart.

A tab an agent works in shows a dot, "An agent is driving this tab", so a page you did not open yourself never changes without a sign.

## Back and forward {#history}

The back and forward buttons on the side of your mouse work in the panel, also over a web page. In a browser tab they go back and forward through its pages; in a Files tab they go back and forward through the folders you opened.

## Files {#files}

Press **Ctrl+P** or choose **Files** in the launcher. A new Files tab starts in your home folder, with the folder's contents on the right and the preview on the left.

- Click a folder to open it and a file to preview it. **Filter files…** narrows the list.
- The path at the top leads back: click a folder in it to go there, or click beside the names to type a path and press **Enter**.
- **Add to chat** attaches the file on screen to your next message, just as **+ → Files…** does. Right-click a file in the list for the same action.
- **Open in** and the program's name opens the file in the program your system uses for it, or **Open** where the system names none.

| File                                            | Preview                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------- |
| PDF                                             | The PDF viewer, with its pages, zoom and search.                    |
| Pictures, including SVG                         | The picture.                                                        |
| Sound and video, such as MP3, WAV, MP4 and WebM | A player.                                                           |
| Web pages (HTML)                                | The page, with no scripts and nothing loaded from the network.      |
| Markdown                                        | Formatted, as a reply is.                                           |
| CSV                                             | A table, with the first row as its header.                          |
| Mermaid diagrams (`.mmd`, `.mermaid`)           | The diagram.                                                        |
| Vega-Lite charts (`.vega-lite`)                 | The chart.                                                          |
| Other text                                      | The text as written. Of a long file, only its first part.           |
| Anything else                                   | Its kind and size, such as "Word document, 48 KB", and **Open in**. |

A preview only shows the file: nothing in it runs, and nothing leaves your computer. Unless the app is at Bypass all permissions, Hearthscale does not open a file inside a folder that holds credentials or a browser profile; the preview says why.

:::figure{caption="The Files panel: the folder's contents on the right, a formatted Markdown preview on the left, and Add to chat and Open in at the top."}
![The Files panel beside a conversation about a garden plan, with the folder's files on the right, garden-plan.md shown formatted on the left, and the path at the top with the Add to chat and Open in buttons.](/docs/images/files-preview.jpg)
:::

## Browser {#browser}

Press **Ctrl+T** or choose **Browser** in the launcher for a new browser tab. Type an address and press **Enter**, or type words to search Google.

The address rests as the site's name. Point at it to edit the address, to see whether the connection is encrypted, or to open the page in your own browser. The buttons before it go back, forward and reload. The **⋮** menu holds **Find in page**, **Print…**, the zoom, **Open in your browser** and **New tab**.

A browser tab keeps its page while you are elsewhere: switch to another conversation, open Settings or the Marketplace, and when you come back the page is where you left it, with what you typed and how far you scrolled. The page stays loaded until you close the tab, archive or delete the conversation, or quit Hearthscale; after a restart, or when you restore the conversation from the archive, the tab opens its address again. When an agent works in a browser tab, you see its page as it works.

The browser tab shares its sign-ins with an agent's browsing, so a site you sign in to here is open to the agent too. See [Browse with an agent](/docs/app/use/browser).

## Diff {#diff}

The Diff panel shows the changes in a Git repository. It reads with your own access, so it never asks for permission; like a file preview, it does not open a folder that holds credentials or a browser profile unless the app is at Bypass all permissions, and it says how many changed files it leaves out for that reason. Choose the repository at the top, then **Working tree**, **Staged**, or **Compared with** a branch. Expand a file to see its changes, and the unchanged lines around them when you need them. The reload button reads the changes again.

Select lines and choose **Comment** to add a review comment about them to your next message. It waits in the composer as a chip with the file's name and lines.

The panel offers folders you gave the app that are Git repositories. Git must be installed on your computer and available on its PATH. A new file that Git does not track yet does not show here; look for it in the Files panel.

## Terminal {#terminal}

Press **Ctrl+backtick** or choose **Terminal** in the launcher. The terminal is your own shell (PowerShell on Windows, your login shell on macOS and Linux) and starts in your home folder. Its tab names the shell and the folder, for example "PowerShell in Documents".

:::callout{type="info" title="The terminal is your own shell"}
Commands you type here run with your own access, outside the agent's sandbox. They are separate from the agent's commands, which follow the app's [permission level](/docs/app/settings/permissions#level).
:::

Right-click in the terminal for **Copy**, **Paste** and **Send selection to the composer**, which adds the selected lines to your next message as a chip. **Ctrl+C** stops the running command; copy with **Ctrl+Shift+C** and paste with **Ctrl+V**, or **⌘C** and **⌘V** on macOS. When the shell exits, the tab says so and offers **Restart**. Closing the tab ends its shell.

An app's own page can open a terminal too, and type into it. At **Supervised** it asks first, with the folder and the shell, and again for each line the page types. At **Auto** a review decides on the open, and on each line the built-in check does not let through at once. At **Full access** the terminal opens and every line runs.

## Panels from apps {#apps}

An app can offer panels of its own, and a plugin attached to the app can add its panels under **From other apps** ([Plugins](/docs/app/use/apps#plugins)). A tool's result may also open as a tab when you ask for it there.

A panel an app or a plugin draws is that app's own page, with that app's access: its backend, its conversations and its permission level. A tool's result that opens as a tab runs in its own frame: it can draft text into your composer, call its own app's tools and open an `https` link in your browser, and reach nothing else.
