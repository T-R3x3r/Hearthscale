---
title: Keyboard
description: Every shortcut the client ships with, as it reads on each platform, and how to change one.
section: Settings and privacy
order: 140
---

Every shortcut is a combination of modifiers and one key. The defaults use the
Control key on every platform; the client prints a combination the way the
platform writes it, so the same default reads `Ctrl+B` on Windows and Linux
and `⌃B` on macOS.

## The shortcuts {#shortcuts}

| Command          | Windows and Linux | macOS    |
| ---------------- | ----------------- | -------- |
| Toggle sidebar   | `Ctrl+B`          | `⌃B`     |
| Toggle panel     | `Ctrl+.`          | `⌃.`     |
| New browser tab  | `Ctrl+T`          | `⌃T`     |
| Open files panel | `Ctrl+P`          | `⌃P`     |
| Open terminal    | `` Ctrl+` ``      | `` ⌃` `` |
| Open settings    | `Ctrl+,`          | `⌃,`     |

A combination names the physical key, not the character it types, so a
shortcut keeps working when the keyboard layout changes.

Three of these open a [panel](/docs/panels/), and a panel exists only where
the app you are in offers it: in an app with no terminal, `` Ctrl+` `` does
nothing. Where the app already has a terminal open, the shortcut returns to
that tab rather than starting a second shell.

## Changing a shortcut {#change}

Open Settings and choose Keybindings. Each command shows its combination in a
chip.

1. Click the chip. It reads "Press keys…" and shows the modifiers you hold.
2. Press the new combination. The first key that is not a modifier saves it.
3. Press Escape instead to keep the current combination.

If the combination is already used by another command, the row says so and
offers two choices: **Use here instead** moves the combination to this command
and leaves the other one without a shortcut, and **Keep** changes nothing.

The × beside a chip removes the command's shortcut. **Reset** beside a changed
command restores its default, and **Reset all to defaults** at the top of the
page restores every one.
