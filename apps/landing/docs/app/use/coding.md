---
title: Use Ash as a coding agent
description: Use Ash as a coding agent with local models. Give Ash a repository, review the changes in Diff, and run your own commands in Terminal.
---

Give Ash access to a repository, then use Diff to review changes and Terminal
to run your own commands beside the conversation.

## Start with a repository

1. Choose **+ → A folder → Read and write…** in the composer.
2. Select the repository.
3. Describe the change and how it should be checked.

> Find where request timeouts are configured, improve the error message and show the changed files.

[Projects](/docs/app/use/conversations#projects) share a working folder across
conversations. Type **@** to find files there.

## Review changes in Diff {#diff}

Install Git, open Diff and choose **Choose a repository**. This grants Diff
read access. Split a tile to place Diff beside the conversation.

:::figure{caption="Diff beside Ash: the working tree's changes, and a comment on lines 4 to 8 waiting above Ash's composer."}
![Hearthscale with an Ash conversation in the left tile and the Diff app in the right tile, showing the changes to two files of the weather-widget repository, and the chip forecast.js L4-L8 above Ash's composer.](/docs/images/diff-light.jpg)
:::

Choose **Working tree** for unstaged changes, **Staged**, or **Compared with**
a branch. Click **unmodified lines** to expand context, filenames to collapse
files, or the reload button to refresh. Lines are coloured by their
language when Diff knows it. **Split** shows the old file beside the new one,
and **Wrap** wraps long lines; **Unified** and **No wrap** undo them. The tab
keeps both choices.

To review the current branch of a repository as a pull request, open a new
tab and choose **More tools → Pull request**. It lists the commits the base
branch does not hold, newest first. **All changes** shows the whole branch
from where it left the base, and a commit shows its own change. Choose the
base from the menu beside the repository; it starts as `main` or `master`
where the repository has one.

To comment, click a changed line and optionally Shift-click another in the
same file. Choose **Comment**, write your message and send. The selected
lines appear as a composer chip.

Working tree excludes untracked files; find them in [Files](/docs/app/use/files#files-app).
Diff also omits credential folders and reports the omitted count.

## Use the terminal {#terminal}

Open Terminal and choose a folder. Each tab starts a separate shell in the
last chosen folder: PowerShell on Windows, your login shell on Linux.

:::figure{caption="Terminal beside Ash: your own shell in the repository's folder."}
![Hearthscale with an Ash conversation in the left tile and the Terminal app in the right tile, showing PowerShell in the weather-widget folder with the output of git log and git diff.](/docs/images/terminal-light.jpg)
:::

:::callout{type="info" title="The terminal is your own shell"}
Your commands run with your own access, outside the agent's sandbox.
Keystrokes go straight to the shell; app code cannot read them.
:::

- **Ctrl+C** interrupts. **Ctrl+Shift+C** copies and **Ctrl+V** pastes.
- Right-click for **Copy**, **Paste** or **Send selection to the composer**.
- Printed web links open in your system browser.
- **Restart** starts an exited shell in the same folder. Closing the tab ends it.

Agents run commands in Bash, using Git for Windows or another `bash.exe` on
PATH on Windows. Commands taking about ten seconds continue in the background.
Their transcript rows let the agent read output and you **Stop** the command
and its child processes.

## Use Claude Code or Codex {#claude-code-codex}

Claude Code and Codex can also run on the models of your Hearthscale Servers, in a terminal tab beside the conversation. See [Use Claude Code and Codex with your models](/docs/app/extend/coding-tools).

## Keep the scope clear

Review file changes and command output before committing. Regenerating a
reply does not undo completed work. Agent actions follow the app's
[permission level](/docs/app/settings/permissions).
