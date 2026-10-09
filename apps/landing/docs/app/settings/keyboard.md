---
title: Keyboard shortcuts
description: Work with tiles and tabs from the keyboard, and change the bindings.
---

Open **Settings → Keybindings** to see or change the bindings on this computer.

:::figure{caption="Select a binding in Settings → Keybindings to change it."}
![The Keybindings page in a Settings tab, with the commands to fold the Settings navigation, open a new browser tab, Settings, Split right, Maximize or restore tile and Close tab, and the composer's keys below them.](/docs/images/keybindings-light.jpg)
:::

## Default shortcuts

| Action                   | Windows and Linux | macOS |
| ------------------------ | ----------------- | ----- |
| New browser tab          | Ctrl+T            | ⌃T    |
| Open settings            | Ctrl+,            | ⌃,    |
| Split right              | Ctrl+\            | ⌃\    |
| Maximize or restore tile | Ctrl+Shift+M      | ⌃⇧M   |
| Close tab                | Ctrl+W            | ⌃W    |

On macOS, **⌃ means Control**, not Command. These are the defaults; a binding you changed in Settings takes their place. The bindings work wherever the focus is in the window, also inside a web page or an app's screen.

- **New browser tab** opens a page of your [browser app](/docs/app/use/browser) as a tab in the tile you work in. It does nothing while web links open in your system's browser.
- **Open settings** opens Settings as a tab, or brings its tab to the front.
- **Split right**, **Maximize or restore tile** and **Close tab** act on the tile you work in ([Tiles, tabs and the rail](/docs/app/use/workspace)).

**Toggle settings navigation** folds the navigation of the Settings tab to its icons, and opens it again; in a tile narrower than 640 pixels the navigation always shows only its icons. The command has no shortcut until you give it one. Ash's sidebar has its own **Hide sidebar** button.

## Change a binding

Use **Filter shortcuts** to find a command. Click its binding, shown as **Not set** when it has none, and press the combination you want to use; **Escape** cancels, so Escape itself cannot be a binding. When another command already uses the combination, the page says so: **Use here instead** moves it to this command and leaves the other without a shortcut, and **Keep** leaves both as they were. **Reset** returns one changed command to its default, and **Reset all to defaults** returns them all. The **×** beside a binding removes it, so the command has no shortcut.

The **Composer** section shows the keys of the composer, **Send message** and **New line**, which you cannot change. The bindings are stored in `keybindings.json` in Hearthscale's shared folder; a change made there by hand applies at the next start.

## In a conversation

**Enter** sends your message. **Shift+Enter** adds a line. Type **/** at the start of a line for the commands and skills, or **@** at the start of a word for a file, a folder or an item an app offers. **Arrow Up** in an empty composer brings back your earlier messages. See [Write a message](/docs/app/use/composer).

While the focus is not in a text field, a request on the composer takes **Enter** for its first answer and **Escape** for **Not now**, and a question takes the number keys for its answers ([Answer a request](/docs/app/use/composer#requests)).

## In the Terminal app

**Ctrl+C** interrupts the running command. Use **Ctrl+Shift+C** to copy the selected output and **Ctrl+V** to paste; on macOS, **⌘C** and **⌘V**. See [Use the terminal](/docs/app/use/coding#terminal).
