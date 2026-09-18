---
title: Work with code
description: Attach a repository, ask for a focused change and review the diff.
---

Use an app with file, diff and terminal panels to work on a local repository. The agent works in the folders you give it access to, using the model selected for that conversation.

## Start with a repository

1. Open a conversation and choose **+ → Attach external folder**.
2. Select the repository folder and review the access request.
3. Describe a concrete task, including how you want the change verified.

> Find where request timeouts are configured. Explain what happens when a request times out, then make the error message more useful. Show me the changed files.

## Review changes {#diff}

Open the **Diff** panel. Choose the repository and whether to inspect working-tree changes, staged changes or a comparison with another branch.

Expand a file to inspect its changes. Select lines and choose **Comment** to attach a review comment to your next message.

The diff uses Git's view of the repository. A newly created, untracked file may not appear there; check the **Files** panel as well. Git must be installed and available on your computer's PATH.

## Use the terminal {#terminal}

Open the **Terminal** panel from the panel launcher or press **Ctrl+backtick**. The first time an app opens a terminal in a folder, Hearthscale asks you to approve it.

:::callout{type="info" title="The terminal is your own shell"}
Commands you type in this panel run with your user permissions, outside the agent's sandbox. The terminal is separate from the agent's reviewed tool calls.
:::

On Windows, the terminal panel uses PowerShell; the agent's shell commands use Git Bash. On macOS and Linux, the panel uses your configured shell.

Select output, open its context menu and choose **Send selection to the composer** when you want the agent to explain a failure. Closing the terminal tab ends that shell.

## Keep the scope clear

Ask for one change at a time when possible. Review the diff and command output before committing. Regenerating a reply does not undo work already written to disk.

See [permissions](/docs/app/settings/permissions) for how file changes and commands are approved.
