---
title: Work with code
description: Give an agent a repository, ask for a focused change and review the diff.
---

Use an app with the Files, Diff and Terminal panels, such as Ash, to work on a repository on your computer. The agent works in the folders you give it, with the model the conversation uses.

## Start with a repository

1. Open a conversation and choose **+ → A folder → Read and write…** in the composer.
2. Select the repository's folder.
3. Describe a concrete task, including how you want the change checked.

> Find where request timeouts are configured. Explain what happens when a request times out, then make the error message more useful. Show me the changed files.

Filing the conversation in a [project](/docs/app/use/conversations#projects) gives the agent a folder of its own to work in, and **@** finds the files there.

## Review changes {#diff}

After a reply that changed files, **Show changes** under the list of changed files opens them in the [Diff panel](/docs/app/use/panels#diff). You can also open **Diff** from the panel's launcher and choose the repository and whether to see the working tree, the staged changes or a comparison with another branch.

Select lines and choose **Comment** to send a review note about them with your next message.

## Use the terminal {#terminal}

Open the [Terminal panel](/docs/app/use/panels#terminal) with **Ctrl+backtick** to run your own commands beside the conversation. It is your own shell and runs outside the agent's sandbox. When a command fails, select its output, right-click and choose **Send selection to the composer** to ask the agent about it.

The agent's own commands run in Bash: on Windows, the Bash that comes with Git for Windows, so Git must be installed there. The terminal panel runs PowerShell on Windows and your login shell on macOS and Linux.

A long command of the agent's, such as a test run or a development server, keeps running in the background after a few seconds. The transcript shows it as **Running in the background**, the agent reads its output while it works, and **Stop** on its row ends it with everything it started. See [Work that goes on beside the reply](/docs/app/use/composer#helpers).

## Keep the scope clear

Ask for one change at a time when you can. Review the diff and the command output before you commit. Regenerating a reply does not undo work already written to disk.

See [permissions](/docs/app/settings/permissions) for how file changes and commands are handled at each level.
