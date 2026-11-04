---
title: Keyboard shortcuts
description: Work with tiles and tabs from the keyboard, and change the bindings.
---

Open **Settings → Keybindings** to see or change the bindings on this computer.

:::figure{caption="Select a binding in Settings → Keybindings to change it."}
![The Keybindings page in a Settings tab, with the commands to fold the Settings navigation, open a new browser tab, Settings, Split right, Maximize or restore tile, Close tab, Go back with Mouse 4 and Go forward with Mouse 5, and a command to open each app below them.](/docs/images/keybindings-light.jpg)
:::

## Default shortcuts

| Action                   | Keys         |
| ------------------------ | ------------ |
| New browser tab          | Ctrl+T       |
| Open settings            | Ctrl+,       |
| Split right              | Ctrl+\       |
| Maximize or restore tile | Ctrl+Shift+M |
| Close tab                | Ctrl+W       |
| Go back                  | Mouse 4      |
| Go forward               | Mouse 5      |

A binding you change in Settings replaces the default. The bindings work wherever the focus is in the window, including inside a web page or an app's screen.

- **New browser tab** opens a page of your [browser app](/docs/app/use/browser) as a tab in the active tile. It does nothing while web links open in your system's browser.
- **Open settings** opens Settings as a tab, or brings its tab to the front.
- **Split right**, **Maximize or restore tile** and **Close tab** act on the active tile ([Tiles, tabs and the rail](/docs/app/use/workspace)).
- **Go back** and **Go forward** work like the back and forward buttons in a web browser. They work in Settings, Help, the Marketplace, web pages and apps that support them. A mouse button acts on the tile under the pointer, and a key acts on the active tile. In the Hearthscale Server window, the side buttons always go back and forward.

Each app's screen in the rail or a tab has its own command, such as **Open Files**, which opens it in the active tile. These commands have no shortcut until you assign one. While the app is off, its command is not listed and its shortcut does nothing; the shortcut works again when you turn the app on. An app's own hotkeys, which work in any program, are set on the app's settings page: see [What starts an app](/docs/app/use/apps#triggers).

**Toggle settings navigation** collapses the Settings column to its icons, or expands it again. In a tile narrower than 640 pixels, the column always shows only its icons. The command has no shortcut until you assign one. Ash's sidebar has its own **Hide sidebar** button.

## Change a binding

To find a command, type in **Filter shortcuts**. Click the command's binding, which shows **Not set** when it has none, and press the keys you want, or a side button on your mouse. **Escape** cancels, so Escape itself cannot be a binding.

If another command already uses those keys, a line under the command says which one:

- **Use here instead** moves the keys to this command and leaves the other command without a shortcut.
- **Keep** leaves both as they were.

**Reset** returns one changed command to its default, and **Reset all to defaults** returns them all. The **×** beside a binding removes it, so the command has no shortcut.

The **Composer** section shows the composer's keys, **Send message** and **New line**. You cannot change them. Hearthscale stores the bindings in `keybindings.json` in the [shared folder](/docs/app/settings/troubleshooting#data). If you edit that file, the change applies when you next start Hearthscale.

## Keys in a conversation {#in-a-conversation}

**Enter** sends your message, and **Shift+Enter** adds a line. Type **/** at the start of a line for commands and skills. Type **@** at the start of a word for a file, a folder or an item from an app. In an empty composer, **Arrow Up** brings back your earlier messages. See [Write a message](/docs/app/use/composer).

When the focus is not in a text field, **Enter** chooses a request's first answer, and **Escape** chooses **Not now**. For a question, the number keys choose its answers ([Answer a request](/docs/app/use/composer#requests)).

## Keys in the Terminal app {#in-the-terminal-app}

**Ctrl+C** interrupts the running command. **Ctrl+Shift+C** copies the selected output, and **Ctrl+V** pastes. See [Use the terminal](/docs/app/use/coding#terminal).
