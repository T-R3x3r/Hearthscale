---
title: Work with code
description: Give an agent a repository, review its changes in Diff, and run your own commands in Terminal.
---

Ash can work on a repository on your computer. Open the **Diff** and **Terminal** apps beside the conversation to review changes and run your own commands. The agent works in the folders you give it, with the model the conversation uses.

## Start with a repository

1. Open a conversation and choose **+ → A folder → Read and write…** in the composer.
2. Select the repository's folder.
3. Describe a concrete task, including how you want the change checked.

> Find where request timeouts are configured. Explain what happens when a request times out, then make the error message more useful. Show me the changed files.

A [project](/docs/app/use/conversations#projects) gives its conversations a shared working folder. Type **@** in the composer to find files there.

## Review changes in Diff {#diff}

Git must be installed on your computer for Diff to read changes.

1. Open **Diff** from the rail. To place it beside the conversation, split the tile and choose Diff under **More tools** in the new tab.
2. On first use, click **Choose a repository** and select the repository's root folder. This gives Diff read access to that repository only.

:::figure{caption="Diff beside Ash: the working tree's changes, and a comment on lines 4 to 8 waiting above Ash's composer."}
![Hearthscale with an Ash conversation in the left tile and the Diff app in the right tile, showing the changes to two files of the weather-widget repository, and the chip forecast.js L4-L8 above Ash's composer.](/docs/images/diff-light.jpg)
:::

- Use the menus at the top to choose a repository and a comparison: **Working tree** for unstaged changes, **Staged** for staged changes, or **Compared with** a branch for changes committed since the branches diverged.
- Each file shows its changes with the surrounding lines. Click **unmodified lines** to see more of the file, or the file's name to collapse it. **Collapse all** and **Expand all** collapse or expand every file.
- The reload button reads the changes again.

To comment on a change:

1. Click a changed line. To select a range, **Shift-click** another line in the same file.
2. Choose **Comment**. A chip above the composer shows the file's name and line numbers.
3. Write your comment in the composer and send it. The agent receives your message and the selected lines.

Untracked files do not appear under **Working tree**; look for them in [Files](/docs/app/use/files#files-app). Diff omits changes inside folders that hold credentials and shows how many files it left out.

## Use the terminal {#terminal}

Open **Terminal** from the rail to run your own commands beside the conversation. On first use, click **Choose a folder** to select where the shell starts. Terminal runs Windows PowerShell on Windows and your login shell on macOS and Linux, with your own access. Each Terminal tab starts a separate shell in the last folder you chose.

:::figure{caption="Terminal beside Ash: your own shell in the repository's folder."}
![Hearthscale with an Ash conversation in the left tile and the Terminal app in the right tile, showing PowerShell in the weather-widget folder with the output of git log and git diff.](/docs/images/terminal-light.jpg)
:::

:::callout{type="info" title="The terminal is your own shell"}
Commands you type here run with your own access, outside the agent's sandbox. They are separate from the agent's commands, which follow the app's [permission level](/docs/app/settings/permissions#level). What you type goes straight to the shell; the Terminal app never sees it.
:::

- **Ctrl+C** stops the running command. Copy with **Ctrl+Shift+C** and paste with **Ctrl+V**, or **⌘C** and **⌘V** on macOS.
- Right-click for **Copy**, **Paste** and **Send selection to the composer**, which puts the selected lines above the composer as a chip. Use it to ask the agent about an error.
- A web address the shell prints is a link that opens in your system's browser.
- When the shell exits, the tab says so, for example "This shell exited (code 1).", and offers **Restart**, which starts a new shell in the same folder. Closing the tab ends its shell.

The agent's commands run in Bash. On Windows, this is the Bash included with Git for Windows, or another `bash.exe` on your `PATH`. Install Git for Windows if neither is available.

An agent command that takes longer than about ten seconds, such as a test run or development server, continues in the background. The transcript shows **Running in the background**, and the agent can read its output while it works. Choose **Stop** on the row to end the command and every process it started. See [Helpers, programs and background commands](/docs/app/use/composer#helpers).

## Keep the scope clear

Ask for one change at a time when you can. Review the diff and the command output before you commit. Regenerating a reply does not undo work already written to disk.

See [permissions](/docs/app/settings/permissions) for how file changes and commands are handled at each level.
