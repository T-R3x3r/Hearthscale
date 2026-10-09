---
title: Work with code
description: Give an agent a repository, review its changes in Diff, and run your own commands in Terminal.
---

Ash can work on a repository on your computer. Put the **Diff** and **Terminal** apps beside the conversation to review what it changed and to run your own commands. The agent works in the folders you give it, with the model the conversation uses.

## Start with a repository

1. Open a conversation and choose **+ → A folder → Read and write…** in the composer.
2. Select the repository's folder.
3. Describe a concrete task, including how you want the change checked.

> Find where request timeouts are configured. Explain what happens when a request times out, then make the error message more useful. Show me the changed files.

Filing the conversation in a [project](/docs/app/use/conversations#projects) gives the agent a folder of its own to work in, and **@** finds the files there.

## Review changes in Diff {#diff}

Open **Diff** from the rail, or split the tile and pick it under **More tools** in the new tab, so it sits beside the conversation. The first time, choose **Choose a repository** and pick the repository's top folder. Diff may then read the changes of that repository, and nothing else.

:::figure{caption="Diff beside Ash: the working tree's changes, and a comment on lines 4 to 8 waiting above Ash's composer."}
![Hearthscale with an Ash conversation in the left tile and the Diff app in the right tile, showing the changes to two files of the weather-widget repository, and the chip forecast.js L4-L8 above Ash's composer.](/docs/images/diff-light.jpg)
:::

- The menu at the top picks the repository, and the one beside it what to compare: **Working tree** for the changes you have not staged, **Staged**, or **Compared with** a branch, which shows the commits since your branch left it.
- Each file shows its changes with the lines around them. Click **unmodified lines** to see more of the file, and a file's name to fold it. **Collapse all** and **Expand all** fold every file.
- The reload button reads the changes again.

To comment on a change, click a line of a change, **Shift-click** another line of the same file to select the lines between, and choose **Comment**. The lines wait above the composer as a chip with the file's name and line numbers. Type what you want in the composer and send it: the agent gets your words with the lines you selected.

Diff reads with Git, which must be installed on your computer. A new file that Git does not track yet does not show under **Working tree**; look for it in [Files](/docs/app/use/files#files-app). Changes inside a folder that holds credentials are left out, and Diff says how many.

## Use the terminal {#terminal}

Open **Terminal** from the rail to run your own commands beside the conversation. The first time, choose **Choose a folder**: your shell starts there. It is your own shell, Windows PowerShell on Windows and your login shell on macOS and Linux, and it runs with your own access. Each Terminal tab starts its own shell, in the last folder you chose.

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

The agent's own commands run in Bash: on Windows, the Bash that comes with Git for Windows, or another `bash.exe` on your `PATH`, so install Git for Windows if you have neither.

A long command of the agent's, such as a test run or a development server, keeps running in the background after about ten seconds. The transcript shows it as **Running in the background**, the agent reads its output while it works, and **Stop** on its row ends it with everything it started. See [Work that goes on beside the reply](/docs/app/use/composer#helpers).

## Keep the scope clear

Ask for one change at a time when you can. Review the diff and the command output before you commit. Regenerating a reply does not undo work already written to disk.

See [permissions](/docs/app/settings/permissions) for how file changes and commands are handled at each level.
